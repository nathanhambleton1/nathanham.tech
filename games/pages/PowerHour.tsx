// TypeScript interfaces for Wake Lock API
interface WakeLockSentinel extends EventTarget {
  release: () => Promise<void>;
  type: 'screen' | 'system';
  addEventListener: (type: 'release', listener: () => void) => void;
}

interface Navigator {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinel>;
  };
}
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { SpotifyPlayer } from "../components/SpotifyPlayer";
import { useSpotify } from "../hooks/use-spotify";
import { AsciiArt, Box, CharBar, Checkbox, GamePage, Section, Segments, TermButton } from "../components/terminal";

const INTERVALS = [
  { value: 60, label: "1:00" },
  { value: 90, label: "1:30" },
  { value: 120, label: "2:00" },
  { value: 0, label: "Random" },
];

const PowerHour = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  // interval between sips in seconds (default 60 = 1:00)
  const [intervalSeconds, setIntervalSeconds] = useState(60);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isComplete, setIsComplete] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  // Web Audio API refs for mixing where supported
  const audioCtxRef = useRef<AudioContext | null>(null);
  const beepBufferRef = useRef<AudioBuffer | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  // Wake lock / keep-awake refs
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const videoFallbackRef = useRef<HTMLVideoElement | null>(null);
  // refs for scheduling sips (works with fixed or random intervals)
  const previousMinute = useRef(0);
  const nextSipAtRef = useRef<number>(60);
  const lastSipAtRef = useRef<number>(0);
  const currentIntervalRef = useRef<number>(60);
  const sipCountRef = useRef<number>(0);
  const [sipCount, setSipCount] = useState(0);
  const [randomMode, setRandomMode] = useState(false);
  // Wake lock is enabled automatically (always on)

  const formatInterval = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m)}:${String(s).padStart(2, "0")}`;
  };
  const formatTime = (secs: number) => {
    const s = Math.max(0, Math.floor(secs));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };
  const currentSip = sipCount + (elapsedSeconds < nextSipAtRef.current ? 1 : 0);
  const currentInterval = currentIntervalRef.current || intervalSeconds;
  const progress = Math.max(0, Math.min(100, ((elapsedSeconds - lastSipAtRef.current) / currentInterval) * 100));
  const displayMinutes = Math.floor(elapsedSeconds / 60);
  const displaySeconds = elapsedSeconds % 60;

  const secondsUntilNext = Math.max(0, Math.ceil((nextSipAtRef.current || currentInterval) - elapsedSeconds));
  const totalRemaining = Math.max(0, 3600 - elapsedSeconds);

  const minRandom = 30;
  const maxRandom = 120;
  const randBetween = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
  const totalSips = randomMode ? undefined : Math.floor(3600 / intervalSeconds);

  // Persistence: save/restore state so user can refresh and resume later
  const STORAGE_KEY = "powerhour_state_v1";

  type PersistedState = {
    elapsedSeconds: number;
    intervalSeconds: number;
    randomMode: boolean;
    soundEnabled?: boolean;
    nextSipAt: number;
    lastSipAt: number;
    currentInterval: number;
    sipCount: number;
    isComplete: boolean;
    timestamp?: number;
  };

  const saveStateToStorage = () => {
    try {
      const state: PersistedState = {
        elapsedSeconds,
        intervalSeconds,
        randomMode,
        soundEnabled,
        nextSipAt: nextSipAtRef.current || 0,
        lastSipAt: lastSipAtRef.current || 0,
        currentInterval: currentIntervalRef.current || intervalSeconds,
        sipCount: sipCountRef.current || 0,
        isComplete,
        timestamp: Date.now(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Failed to save power hour state:", err);
    }
  };

  const loadStateFromStorage = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s: PersistedState = JSON.parse(raw);
      const totalDuration = 3600;
      const es = Math.max(0, Math.min(totalDuration, s.elapsedSeconds || 0));

      // Restore core states and refs. Do not auto-start the timer; allow user to resume.
      setElapsedSeconds(es);
      setIntervalSeconds(s.intervalSeconds || 60);
      setRandomMode(!!s.randomMode);
      setSoundEnabled(!!s.soundEnabled);
      nextSipAtRef.current = s.nextSipAt || (s.randomMode ? randBetween(minRandom, maxRandom) : s.intervalSeconds || 60);
      lastSipAtRef.current = s.lastSipAt || 0;
      currentIntervalRef.current = s.currentInterval || s.intervalSeconds || 60;
      sipCountRef.current = s.sipCount || 0;
      setSipCount(sipCountRef.current);
      setIsComplete(!!s.isComplete);
    } catch (err) {
      console.warn("Failed to load power hour state:", err);
    }
  };

  const clearStateStorage = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      // ignore
    }
  };

  useEffect(() => {
    let animationFrameId: number;
    let lastTime = Date.now();
    const totalDuration = 3600;

    const updateTimer = () => {
      const now = Date.now();
      const delta = now - lastTime;

      if (delta >= 1000) { // Update every second
        lastTime = now - (delta % 1000); // Compensate for drift

        setElapsedSeconds((prev) => {
          const newSeconds = prev + 1;

          // If we haven't scheduled nextSipAt yet (fresh start), ensure it's set
          if (!nextSipAtRef.current) {
            const firstInterval = randomMode ? randBetween(minRandom, maxRandom) : intervalSeconds;
            currentIntervalRef.current = firstInterval;
            nextSipAtRef.current = firstInterval;
          }

          // Check if we've reached or passed the next scheduled sip
          if (newSeconds >= nextSipAtRef.current && newSeconds <= totalDuration) {
            sipCountRef.current += 1;
            setSipCount(sipCountRef.current);
            playBeep();
            toast.success(`Sip ${sipCountRef.current}!`, {
              description: "Take a sip!",
            });

            lastSipAtRef.current = nextSipAtRef.current;
            if (randomMode) {
              const nextInterval = randBetween(minRandom, maxRandom);
              currentIntervalRef.current = nextInterval;
              nextSipAtRef.current = lastSipAtRef.current + nextInterval;
            } else {
              currentIntervalRef.current = intervalSeconds;
              nextSipAtRef.current = lastSipAtRef.current + intervalSeconds;
            }
              // Persist after scheduling a sip
              try {
                saveStateToStorage();
              } catch (err) {
                // ignore
              }
          }

          // If we've reached the end of the hour
          if (newSeconds >= totalDuration && !isComplete) {
            setIsRunning(false);
            setIsComplete(true);
            toast.success("Power Hour complete!", {
              description: `You made it through ${sipCountRef.current} sips!`,
            });
          }

            // Persist elapsed time and scheduling each second
            try {
              saveStateToStorage();
            } catch (err) {
              // ignore
            }

          return newSeconds;
        });
      }

      if (isRunning && elapsedSeconds < totalDuration) {
        animationFrameId = requestAnimationFrame(updateTimer);
      }
    };

    if (isRunning && elapsedSeconds < totalDuration) {
      animationFrameId = requestAnimationFrame(updateTimer);
    }

    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [isRunning, elapsedSeconds, isComplete, soundEnabled, audioUnlocked]);

  // Manage wake lock when preference or running state changes
  // Acquire wake lock on mount and re-acquire on visibility change.
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        console.log('Tab visible - reacquiring wake lock');
        await acquireWakeLock();
      }
    };

    // Load any saved state so user can resume where they left off
    try {
      loadStateFromStorage();
    } catch (err) {
      // ignore
    }

    // Set Media Session metadata for iOS media player
    try {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Games',
          artist: 'Power Hour',
          artwork: [
            { src: '/drunk_logo.png', sizes: '512x512', type: 'image/png' }
          ]
        });
      }
    } catch (err) {
      console.warn('Media Session API failed:', err);
    }

    // Try to acquire wake lock immediately when the component mounts
    void acquireWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      void releaseWakeLock();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      void releaseWakeLock();
    };
  }, []);

  // Persist preferences immediately when they change (sound, mode, interval, sip count)
  useEffect(() => {
    try {
      saveStateToStorage();
    } catch (err) {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundEnabled, randomMode, intervalSeconds, sipCount]);

  const playBeep = () => {
    if (!soundEnabled) return;
    // Attempt to use WebAudio if available and ready, otherwise fallback
    (async () => {
      // Ensure audio systems are ready (resume suspended contexts, etc.)
      await ensureAudioReady();

      const ctx = audioCtxRef.current;
      const buffer = beepBufferRef.current;
      if (ctx && buffer) {
        try {
          if (ctx.state === "suspended") {
            try {
              await ctx.resume();
            } catch (e) {
              console.warn("Failed to resume AudioContext before beep:", e);
            }
          }

          const src = ctx.createBufferSource();
          src.buffer = buffer;
          if (gainNodeRef.current) src.connect(gainNodeRef.current);
          else src.connect(ctx.destination);
          src.start();
          return;
        } catch (err) {
          console.warn("WebAudio beep play failed:", err);
          // fallback to audio element
          await playAudioElementFallback();
          return;
        }
      }

      // Fallback: play the audio element
      await playAudioElementFallback();
    })();
  };

  const playAudioElementFallback = () => {
    // Return a Promise so callers can await retries
    return new Promise<void>((resolve) => {
      if (!audioRef.current) return resolve();
      const el = audioRef.current;
      try {
        el.pause();
        el.currentTime = 0;
        // Some platforms require `load()` before play after source change
        try {
          el.load();
        } catch {}

        const p = el.play();
        if (p && typeof p.then === "function") {
          p
            .then(() => {
              // immediately pause so we don't overlap if this was only an unlock
              // but do not pause if the user expects to hear the beep now (we just played it)
              // small delay to ensure the beeper finishes when appropriate
              resolve();
            })
            .catch((err) => {
              console.warn("Beep play failed (fallback):", err);
              // Try a quick unlock attempt: play/pause
              tryUnlockAudioElement();
              resolve();
            });
        } else {
          resolve();
        }
      } catch (error) {
        console.error("Error playing beep element:", error);
        resolve();
      }
    });
  };

  // Ensure audio context / element are in a usable state. Called on user gestures and before attempting playback.
  const ensureAudioReady = async () => {
    // If a Web Audio context exists and is suspended, try resuming it
    try {
      const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as
        | typeof AudioContext
        | undefined;

      if (!audioCtxRef.current && Ctx) {
        audioCtxRef.current = new Ctx();
        gainNodeRef.current = audioCtxRef.current.createGain();
        gainNodeRef.current.gain.value = 1.0;
        gainNodeRef.current.connect(audioCtxRef.current.destination);
      }

      if (audioCtxRef.current) {
        if (audioCtxRef.current.state === "suspended") {
          try {
            await audioCtxRef.current.resume();
            setAudioUnlocked(true);
          } catch (err) {
            console.warn("Failed to resume audio context:", err);
          }
        }

        // If we don't have the buffer loaded yet, try to fetch/decode it (non-blocking)
        if (!beepBufferRef.current) {
          try {
            const base = (import.meta as any).env?.BASE_URL ?? "/";
            const url = `${base}beep.mp3`;
            const res = await fetch(url);
            const arr = await res.arrayBuffer();
            const decoded = await audioCtxRef.current.decodeAudioData(arr.slice(0));
            beepBufferRef.current = decoded;
            setAudioUnlocked(true);
          } catch (err) {
            console.warn("Failed to load beep buffer in ensureAudioReady:", err);
          }
        }
      }
    } catch (err) {
      console.warn("ensureAudioReady error:", err);
    }

    // Always attempt to unlock the audio element as well
    try {
      if (audioRef.current) {
        const el = audioRef.current;
        // If element is paused, try a quick muted play/pause to unlock
        if (el.paused) {
          try {
            const originallyMuted = el.muted;
            const originallyVolume = el.volume;
            el.muted = true;
            el.volume = 0;
            await el.play();
            el.pause();
            el.currentTime = 0;
            el.muted = originallyMuted;
            el.volume = originallyVolume;
            setAudioUnlocked(true);
          } catch (err) {
            // ignore: unlock may fail without gesture
          }
        }
      }
    } catch (err) {
      // ignore
    }
  };

  // Called on Start/Resume button pointer down to "unlock" audio on iOS and initialize WebAudio
  const initAudioOnGesture = () => {
    if (audioUnlocked) return;

    // First try to create/unlock the Web Audio API context so we can play
    // short sounds through it (this can allow mixing on some platforms).
    try {
      if (!audioCtxRef.current) {
        const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as
          | typeof AudioContext
          | undefined;
        if (Ctx) {
          audioCtxRef.current = new Ctx();
          // create gain node for volume control
          gainNodeRef.current = audioCtxRef.current.createGain();
          gainNodeRef.current.gain.value = 1.0;
          gainNodeRef.current.connect(audioCtxRef.current.destination);
        }
      }

      // If we have a WebAudio context, fetch and decode the beep into a buffer.
      if (audioCtxRef.current && !beepBufferRef.current) {
        const base = (import.meta as any).env?.BASE_URL ?? "/";
        const url = `${base}beep.mp3`;
        fetch(url)
          .then((res) => res.arrayBuffer())
          .then((arr) => audioCtxRef.current!.decodeAudioData(arr))
          .then((decoded) => {
            beepBufferRef.current = decoded;
            setAudioUnlocked(true);
          })
          .catch((err) => {
            console.warn("Failed to load beep into WebAudio buffer:", err);
            // Fallback: try unlocking the audio element
            tryUnlockAudioElement();
          });
        return;
      }

      // If we reached here and WebAudio isn't available, fall back to unlocking the audio element
      tryUnlockAudioElement();
    } catch (err) {
      console.warn("initAudioOnGesture error:", err);
      tryUnlockAudioElement();
    }
  };

  const tryUnlockAudioElement = () => {
    // Try to unlock the audio element using a silent (muted) quick play/pause.
    // This is less likely to steal audio focus from background music players.
    if (!audioRef.current) return;
    const el = audioRef.current;
    try {
      const originallyMuted = el.muted;
      const originallyVolume = el.volume;
      // Mute and set volume very low to avoid interrupting other audio
      el.muted = true;
      el.volume = 0;
      el.currentTime = 0;
      const p = el.play();
      if (p && typeof p.then === "function") {
        p
          .then(() => {
            el.pause();
            el.currentTime = 0;
            // restore volume/mute
            el.muted = originallyMuted;
            el.volume = originallyVolume;
            setAudioUnlocked(true);
          })
          .catch((err) => {
            // restore and log
            el.muted = originallyMuted;
            el.volume = originallyVolume;
            console.warn("Initial audio unlock failed (muted attempt):", err);
          });
      }
    } catch (err) {
      console.warn("tryUnlockAudioElement error:", err);
    }
  };

  // Acquire a screen wake lock if available; otherwise try a silent video fallback.
  const acquireWakeLock = async () => {
    // Attempt to acquire wake lock regardless of app state (always-on behavior)
    
    try {
      // First, try to release any existing lock
      await releaseWakeLock();
      
      // Check if Wake Lock API is supported
      if ('wakeLock' in navigator) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
          
          // Listen for release events
          wakeLockRef.current.addEventListener('release', () => {
            console.log('Wake Lock was released');
            wakeLockRef.current = null;
          });
          
          console.log('Wake Lock is active');
          return;
        } catch (err: any) {
          console.warn(`Wake Lock request failed: ${err.name}, ${err.message}`);
        }
      }
      
      // Fallback: Use a no-sleep canvas technique (works in most browsers)
      startCanvasFallback();
      
    } catch (err) {
      console.warn('Failed to acquire wake lock:', err);
      startCanvasFallback();
    }
  };

  const startCanvasFallback = () => {
    try {
      // Create a hidden canvas that continuously animates
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      canvas.style.position = 'fixed';
      canvas.style.top = '0';
      canvas.style.left = '0';
      canvas.style.opacity = '0';
      canvas.style.pointerEvents = 'none';
      canvas.id = 'wake-lock-canvas';
      
      if (!document.getElementById('wake-lock-canvas')) {
        document.body.appendChild(canvas);
      }
      
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      // Simple animation that runs continuously
      let frameId: number | null = null;
      const animate = () => {
        // Very light drawing that won't affect performance
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.01)';
        ctx.fillRect(0, 0, 1, 1);

        // Request next frame - this keeps the screen awake
        frameId = requestAnimationFrame(animate);
        // Store the frame ID so we can cancel it later
        (canvas as any)._wakeLockFrameId = frameId;
      };

      animate();
      
    } catch (err) {
      console.warn('Canvas fallback failed:', err);
      startVisibilityFallback();
    }
  };

  // Another fallback: Use visibility API to reset timer on visibility change
  const startVisibilityFallback = () => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Tab is now visible again
        console.log('Tab became visible - ensuring timer integrity');
      }
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    // Store reference to remove later
    (document as any)._visibilityHandler = handleVisibilityChange;
  };

  const releaseWakeLock = async () => {
    try {
      // Release the Wake Lock API if it exists
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
      
      // Clean up canvas fallback
      const canvas = document.getElementById('wake-lock-canvas');
      if (canvas && (canvas as any)._wakeLockFrameId) {
        cancelAnimationFrame((canvas as any)._wakeLockFrameId);
      }
      if (canvas && canvas.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
      
      // Clean up visibility fallback
      if ((document as any)._visibilityHandler) {
        document.removeEventListener('visibilitychange', (document as any)._visibilityHandler);
        delete (document as any)._visibilityHandler;
      }
      
    } catch (err) {
      console.warn('Error releasing wake lock:', err);
    }
  };


  const handleStart = async () => {
    // Ensure audio is ready on each explicit start/resume (helps after source changes)
    await ensureAudioReady();
    setIsRunning(true);
    // Wake lock is managed automatically on mount/visibility; no manual action needed here
    if (elapsedSeconds === 0) {
      previousMinute.current = 0;
      // Play a confirmation beep when the session first starts
      playBeep();
    }
  };

  const handlePause = () => {
    setIsRunning(false);
  };

  const handleReset = () => {
    setIsRunning(false);
    // keep wake lock active (managed on mount/unmount)
    setElapsedSeconds(0);
    setIsComplete(false);
    previousMinute.current = 0;
    // reset scheduling refs and sip counters
    nextSipAtRef.current = randomMode ? randBetween(minRandom, maxRandom) : intervalSeconds;
    lastSipAtRef.current = 0;
    currentIntervalRef.current = randomMode ? nextSipAtRef.current : intervalSeconds;
    sipCountRef.current = 0;
    setSipCount(0);
    // Clear persisted state
    try {
      clearStateStorage();
    } catch (err) {
      // ignore
    }
  };

  /** Seconds between sips, or 0 for a new random gap each time. Starts the hour over. */
  const chooseInterval = (secs: number) => {
    if (isRunning) return;
    const random = secs === 0;
    const first = random ? randBetween(minRandom, maxRandom) : secs;
    setRandomMode(random);
    if (!random) setIntervalSeconds(secs);
    setElapsedSeconds(0);
    setIsComplete(false);
    previousMinute.current = 0;
    nextSipAtRef.current = first;
    lastSipAtRef.current = 0;
    currentIntervalRef.current = first;
    sipCountRef.current = 0;
    setSipCount(0);
    saveStateToStorage();
  };

  return (
    <GamePage
      title="Power Hour"
      intro={
        randomMode
          ? "Random intervals (0:30 to 2:00) for 1 hour."
          : `Take a sip every ${formatInterval(intervalSeconds)} for ${totalSips} sips.`
      }
    >
      {/* Beep audio – BASE_URL handles GitHub Pages subpath like /games/power-hour */}
      <audio
        ref={audioRef}
        src={`${(import.meta as any).env?.BASE_URL ?? '/'}beep.mp3`}
        preload="auto"
        playsInline
      />

      {/* Debug: Spotify State Console Logs */}
      {(() => {
        const spotify = useSpotify();
        console.log('[Spotify] isAuthenticated:', spotify.isAuthenticated);
        console.log('[Spotify] isPlaying:', spotify.isPlaying);
        console.log('[Spotify] currentTrack:', spotify.currentTrack);
        console.log('[Spotify] position:', spotify.position);
        console.log('[Spotify] device_id:', spotify.device_id);
        return null;
      })()}

      <Segments
        label="Time between sips"
        options={INTERVALS}
        value={randomMode ? 0 : intervalSeconds}
        onChange={chooseInterval}
        disabled={isRunning}
      />

      <Box className="mt-3 px-5 py-8 sm:px-8">
        {isComplete ? (
          <div className="py-6 text-center">
            <p className="text-3xl font-bold text-[var(--accent-month)]">Hour complete</p>
            <p className="mt-3 text-white/80">You made it through {sipCount} sips!</p>
          </div>
        ) : (
          <>
            <div className="mb-6 flex justify-between gap-4 text-sm">
              <span className="font-bold text-[var(--accent-month)]">
                {totalSips ? `Sip ${currentSip} / ${totalSips}` : `Sip ${currentSip}`}
              </span>
              <span className="text-white/60">{formatTime(totalRemaining)} left</span>
            </div>
            <p className="sr-only">Next sip in {formatTime(secondsUntilNext)}</p>
            <AsciiArt lines={[formatTime(secondsUntilNext)]} />
          </>
        )}
        <div className="mt-8">
          <CharBar percent={isComplete ? 100 : progress} />
        </div>
      </Box>

      <div className="mt-3 flex gap-3">
        {!isRunning ? (
          <TermButton
            primary
            onPointerDown={initAudioOnGesture}
            onTouchStart={initAudioOnGesture}
            onMouseDown={initAudioOnGesture}
            onClick={handleStart}
            disabled={isComplete}
            className="min-h-14 flex-1 text-lg"
          >
            {elapsedSeconds === 0 ? "Start" : "Resume"}
          </TermButton>
        ) : (
          <TermButton primary onClick={handlePause} className="min-h-14 flex-1 text-lg">
            Pause
          </TermButton>
        )}
        <TermButton onClick={handleReset} className="min-h-14">
          Reset
        </TermButton>
      </div>

      <div className="mb-12 mt-4">
        <Checkbox
          label="Sound"
          hint={soundEnabled ? "No sound? Turn on your ringer." : undefined}
          checked={soundEnabled}
          onChange={setSoundEnabled}
        />
      </div>

      <Section title="Spotify">
        <SpotifyPlayer />
      </Section>
    </GamePage>
  );
};

export default PowerHour;
