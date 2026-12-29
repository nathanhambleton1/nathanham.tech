import { useEffect, useState } from 'react';
import { useSpotify } from '../hooks/use-spotify';
import { Box, CharBar, Notice, TermButton, TextButton } from './terminal';

export const SpotifyPlayer = () => {
  const {
    isAuthenticated,
    isPlaying,
    currentTrack,
    position,
    error,
    login,
    logout,
    togglePlay,
    skipNext,
    skipPrevious,
    seek,
    clearError,
  } = useSpotify();

  const [localPosition, setLocalPosition] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!isDragging) {
      setLocalPosition(position);
    }
  }, [position, isDragging]);

  useEffect(() => {
    if (!isPlaying || !currentTrack) return;

    const interval = setInterval(() => {
      if (!isDragging) {
        setLocalPosition(prev => Math.min(prev + 1000, currentTrack.duration));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isPlaying, currentTrack, isDragging]);

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentTrack) return;
    
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = x / rect.width;
    const newPosition = Math.floor(percentage * currentTrack.duration);
    
    setLocalPosition(newPosition);
    seek(newPosition);
  };

  const handleMouseDown = () => {
    setIsDragging(true);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  if (!isAuthenticated) {
    return (
      <Box>
        {error && <Notice className="mb-4">Connection error: {error}</Notice>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-white/80">Control your music while playing.</p>
          <div className="flex gap-2">
            {error && <TermButton onClick={clearError}>Dismiss</TermButton>}
            <TermButton onClick={login}>{error ? 'Retry' : 'Connect'}</TermButton>
          </div>
        </div>
      </Box>
    );
  }

  return (
    <Box>
      <div className="flex items-center gap-3">
        {currentTrack?.albumArt && (
          <img src={currentTrack.albumArt} alt={currentTrack.album} className="h-12 w-12" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{currentTrack ? currentTrack.name : 'No track playing'}</p>
          <p className="truncate text-sm text-white/60">
            {currentTrack ? currentTrack.artists.join(', ') : 'Start playing music.'}
          </p>
        </div>
        <TextButton onClick={logout}>Disconnect</TextButton>
      </div>

      {currentTrack && (
        <div className="mt-3 flex items-center gap-[1ch] text-xs text-white/60">
          <span>{formatTime(localPosition)}</span>
          <div
            className="min-w-0 flex-1 cursor-pointer py-3 text-sm"
            onClick={handleSeek}
            onMouseDown={handleMouseDown}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <CharBar percent={(localPosition / currentTrack.duration) * 100} />
          </div>
          <span>{formatTime(currentTrack.duration)}</span>
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <TermButton onClick={skipPrevious} disabled={!currentTrack} className="flex-1">
          Prev
        </TermButton>
        <TermButton primary onClick={togglePlay} className="flex-1">
          {isPlaying ? 'Pause' : 'Play'}
        </TermButton>
        <TermButton onClick={skipNext} disabled={!currentTrack} className="flex-1">
          Next
        </TermButton>
      </div>
    </Box>
  );
};
