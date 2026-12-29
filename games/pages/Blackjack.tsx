import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import ConfirmSettingsScreen from "../components/blackjack/ConfirmSettingsScreen";
import DealerGameView from "../components/blackjack/DealerGameView";
import JoinCreateScreen, { EnterNameScreen } from "../components/blackjack/JoinCreateScreen";
import LobbyScreen from "../components/blackjack/LobbyScreen";
import PlayerGameView from "../components/blackjack/PlayerGameView";
import TableMenu, { inviteUrl } from "../components/blackjack/TableMenu";
import TableShell from "../components/blackjack/TableShell";
import { Segments, TermButton } from "../components/terminal";
import * as engine from "../lib/blackjackEngine";
import { run } from "../lib/blackjackEngine";
import { canSplitCards, generateDeck } from "../lib/blackjackRules";
import {
  formatBet, usesChips,
  type BlackjackGame, type BlackjackHand, type BlackjackPlayer, type BlackjackSettings, type ChipRequest, type InsuranceAnswers,
} from "../lib/blackjackTypes";
import supabase from "../lib/drunkSupabase";
import { createRefresher, STALLED_MS, watchGame, type Refresher } from "../lib/liveUpdates";

const KEY_CODE = "blackjack:gameCode";
const KEY_NAME = "blackjack:name";
const KEY_RECENT = "blackjack:recentGames";
const KEY_PLAYER_ID = "blackjack:playerId";
const KEY_SOUND = "blackjack:soundEnabled";

const INSURANCE_MS = 12000;
/** Longer than any normal pause between two steps of a round. */
const STUCK_MS = 5000;

const NEW_TABLE_RULES: BlackjackSettings = {
  num_decks: 6,
  hit_on_soft_17: false,
  blackjack_payout: 1.5,
  insurance_enabled: true,
  double_down_enabled: true,
  split_enabled: true,
  max_splits: 3,
  min_bet: 1,
  max_bet: 100,
  bet_increments: [1, 2, 5, 10, 25],
  chips_enabled: true,
};

type Screen = "join-create" | "enter-name" | "confirm-settings" | "lobby" | "game";

const store = {
  get: (key: string) => {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set: (key: string, value: string) => {
    try { localStorage.setItem(key, value); } catch { /* private browsing */ }
  },
  remove: (...keys: string[]) => {
    try { keys.forEach((key) => localStorage.removeItem(key)); } catch { /* private browsing */ }
  },
};

const recentCodes = (): string[] => {
  try {
    const list = JSON.parse(store.get(KEY_RECENT) || "[]");
    return Array.isArray(list) ? list.filter(Boolean).map(String) : [];
  } catch {
    return [];
  }
};

/** At the top, clear of the buttons people are tapping. */
const say = (title: string, description?: string) =>
  toast(title, { description, position: "top-center", className: "font-mono !rounded-none" });

/** Keep the old value when nothing changed, so a refresh doesn't redraw the table. */
const keep = <T,>(next: T) => (prev: T): T => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);

const findGame = (code: string): Promise<BlackjackGame | null> =>
  run(supabase.from("blackjack_games").select("*").eq("code", code.trim().toUpperCase()).maybeSingle());

const setOnline = (playerId: string, online: boolean) =>
  run(
    supabase
      .from("blackjack_players")
      .update({ is_online: online, last_seen_at: new Date().toISOString() })
      .eq("id", playerId)
  );

const Blackjack = () => {
  const navigate = useNavigate();
  const [screen, setScreen] = useState<Screen>("join-create");
  const [mode, setMode] = useState<"join" | "create">("join");
  const [gameCode, setGameCode] = useState("");
  const [name, setName] = useState("");
  const [rules, setRules] = useState(NEW_TABLE_RULES);
  const [recentGames, setRecentGames] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [game, setGame] = useState<BlackjackGame | null>(null);
  const [player, setPlayer] = useState<BlackjackPlayer | null>(null);
  const [players, setPlayers] = useState<BlackjackPlayer[]>([]);
  const [hands, setHands] = useState<BlackjackHand[]>([]);
  const [chipRequests, setChipRequests] = useState<ChipRequest[]>([]);
  const [insuranceAnswers, setInsuranceAnswers] = useState<InsuranceAnswers>({});

  const [selectedBet, setSelectedBet] = useState(5);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => store.get(KEY_SOUND) !== "false");

  const refresher = useRef<Refresher | null>(null);
  const busyRef = useRef(false);
  const roundIdRef = useRef<string | null>(null);
  const dealtRound = useRef<string | null>(null);
  const turnSound = useRef<HTMLAudioElement | null>(null);

  const atTable = screen === "lobby" || screen === "game";
  const gameId = game?.id;
  const playerId = player?.id;
  const status = game?.status;
  const roundId = game?.current_round_id ?? null;
  const isDealer = !!player?.is_dealer;
  const chipsEnabled = game?.settings?.chips_enabled ?? true;
  const cardsOut = !!status && engine.ROUND_STATUSES.includes(status);
  const inRound = cardsOut || status === "betting";

  // -------------------------------------------------------------------------
  // Live updates, the same way as Drunkopoly: refresh when the database says
  // something changed, and on a slow timer in case a message is missed.
  // -------------------------------------------------------------------------

  const clearTable = useCallback(() => {
    store.remove(KEY_CODE, KEY_PLAYER_ID);
    roundIdRef.current = null;
    setGame(null);
    setPlayer(null);
    setPlayers([]);
    setHands([]);
    setChipRequests([]);
    setInsuranceAnswers({});
    setGameCode("");
    setMenuOpen(false);
    setError(null);
    setScreen("join-create");
  }, []);

  useEffect(() => {
    if (!atTable || !gameId || !playerId) return;
    let stopped = false;
    let timer: number | null = null;

    const refresh = async () => {
      // Ask for the hands of the round we know about now, instead of waiting for
      // the game first. Only a new round needs a second request.
      const knownRound = roundIdRef.current;
      const [nextGame, nextPlayers, requests, knownHands] = await Promise.all([
        engine.loadGame(gameId),
        engine.loadPlayers(gameId),
        run<ChipRequest[]>(
          supabase
            .from("blackjack_chip_requests")
            .select("*")
            .eq("game_id", gameId)
            .eq("status", "pending")
            .order("created_at", { ascending: true })
        ),
        knownRound ? engine.loadHands(knownRound) : Promise.resolve([]),
      ]);
      const round = nextGame.current_round_id;
      const nextHands = !round ? [] : round === knownRound ? knownHands : await engine.loadHands(round);
      const answers: InsuranceAnswers = {};
      if (nextGame.status === "insurance") {
        const rows = await run<any[]>(
          supabase
            .from("blackjack_actions")
            .select("hand_id, action_type")
            .eq("round_id", round)
            .in("action_type", ["insurance_taken", "insurance_declined"])
        );
        for (const row of rows) answers[row.hand_id] = row.action_type === "insurance_taken" ? "taken" : "declined";
      }
      if (stopped) return;

      const me = nextPlayers.find((p) => p.id === playerId);
      if (!me) {
        clearTable();
        say("You were removed from the table");
        return;
      }
      roundIdRef.current = round;
      setGame(keep<BlackjackGame | null>(nextGame));
      setPlayers(keep<BlackjackPlayer[]>(nextPlayers));
      setPlayer(keep<BlackjackPlayer | null>(me));
      setHands(keep<BlackjackHand[]>(nextHands));
      setChipRequests(keep(requests));
      setInsuranceAnswers(keep(answers));
    };

    const live = createRefresher(refresh);
    refresher.current = live;

    const scheduleNext = () => {
      if (stopped) return;
      timer = window.setTimeout(async () => {
        // Don't let one stalled request end the refresh loop.
        await Promise.race([live.now(), new Promise((resolve) => window.setTimeout(resolve, STALLED_MS))]);
        scheduleNext();
      }, document.visibilityState === "hidden" ? 5000 : 2000);
    };

    void live.now();
    scheduleNext();
    const stopWatching = watchGame(
      "live-blackjack",
      gameId,
      ["blackjack_games", "blackjack_players", "blackjack_actions", "blackjack_chip_requests"],
      (change) => {
        live.soon();
        if (change?.table === "blackjack_chip_requests" && change.eventType === "UPDATE" && change.new.player_id === playerId) {
          if (change.new.status === "approved") say("Chips approved", `You received $${change.new.amount}`);
          if (change.new.status === "denied") say("Chip request denied");
        }
      }
    );

    const onVisibility = () => {
      if (document.visibilityState === "visible") void live.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      live.stop();
      refresher.current = null;
      stopWatching();
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [atTable, gameId, playerId, clearTable]);

  useEffect(() => {
    if (!atTable || !roundId) return;
    return watchGame("live-blackjack-hands", roundId, ["blackjack_hands"], () => refresher.current?.soon());
  }, [atTable, roundId]);

  // -------------------------------------------------------------------------
  // Doing things
  // -------------------------------------------------------------------------

  const attempt = async (action: () => Promise<unknown>): Promise<boolean> => {
    try {
      await action();
      return true;
    } catch (e) {
      if (e instanceof engine.MoveError) {
        say(e.message);
      } else {
        console.error("Blackjack action failed", e);
        say("That didn't go through", "Check your connection and try again.");
      }
      return false;
    } finally {
      void refresher.current?.now();
    }
  };

  /** One move at a time, so a double tap can't hit twice. */
  const play = async (action: () => Promise<unknown>): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      return await attempt(action);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // Follow the table between the lobby and the game.
  useEffect(() => {
    if (inRound && screen === "lobby") setScreen("game");
    if (status === "lobby" && screen === "game") setScreen("lobby");
  }, [inRound, status, screen]);

  // The dealer's screen deals once everyone still here has bet.
  useEffect(() => {
    if (!isDealer || !gameId || status !== "betting" || !roundId || dealtRound.current === roundId) return;
    const waitingOn = players.filter((p) => !p.is_dealer && (p.is_online || p.has_placed_bet));
    if (waitingOn.length === 0 || !waitingOn.every((p) => p.has_placed_bet)) return;
    dealtRound.current = roundId;
    void play(() => engine.dealCards(gameId));
  }, [isDealer, gameId, status, roundId, players]);

  // The dealer's screen also moves on from insurance: when everyone has answered,
  // or after a while without them.
  const insuranceOpen = hands.some((h) => h.hand_index === 0 && h.bet_amount >= 2 && !insuranceAnswers[h.id]);
  useEffect(() => {
    if (!isDealer || !gameId || status !== "insurance" || hands.length === 0) return;
    const timer = window.setTimeout(
      () => void attempt(() => engine.resolveInsurance(gameId)),
      insuranceOpen ? INSURANCE_MS : 0
    );
    return () => clearTimeout(timer);
  }, [isDealer, gameId, status, insuranceOpen, hands.length === 0]);

  // The last player's phone plays out the round. If it goes to sleep doing that,
  // the dealer's screen takes over.
  const updatedAt = game?.updated_at;
  const noTurn = !hands.some((h) => h.is_active && h.status === "active");
  const shouldMove = status === "dealer_turn" || status === "resolving" || (status === "playing" && noTurn);
  useEffect(() => {
    if (!isDealer || !gameId || !updatedAt || !shouldMove) return;
    const timer = window.setTimeout(() => void attempt(() => engine.resumeRound(gameId, updatedAt)), STUCK_MS);
    return () => clearTimeout(timer);
  }, [isDealer, gameId, updatedAt, shouldMove]);

  // -------------------------------------------------------------------------
  // Joining and leaving
  // -------------------------------------------------------------------------

  const rememberGame = (code: string) => {
    const list = [code, ...recentCodes().filter((c) => c !== code)].slice(0, 3);
    store.set(KEY_RECENT, JSON.stringify(list));
    setRecentGames(list);
  };

  const sitDown = (table: BlackjackGame, me: BlackjackPlayer) => {
    store.set(KEY_CODE, table.code);
    store.set(KEY_NAME, me.name);
    store.set(KEY_PLAYER_ID, me.id);
    rememberGame(table.code);
    roundIdRef.current = table.current_round_id;
    setGame(table);
    setPlayer(me);
    setPlayers([me]);
    setGameCode(table.code);
    setError(null);
    setScreen(table.status === "lobby" ? "lobby" : "game");
  };

  const joinAs = async (table: BlackjackGame, playerName: string) => {
    const existing = await run<BlackjackPlayer | null>(
      supabase.from("blackjack_players").select("*").eq("game_id", table.id).eq("name", playerName).maybeSingle()
    );
    if (existing) {
      await setOnline(existing.id, true);
      sitDown(table, { ...existing, is_online: true });
      return;
    }
    const me = await run<BlackjackPlayer>(
      supabase
        .from("blackjack_players")
        .insert([{ game_id: table.id, name: playerName, is_dealer: false, balance: 0 }])
        .select()
        .single()
    );
    await run(
      supabase
        .from("blackjack_actions")
        .insert([{ game_id: table.id, player_id: me.id, action_type: "player_joined", details: { name: playerName } }])
    );
    sitDown(table, me);
  };

  /** Runs a step of the join or create screens, showing what went wrong there. */
  const step = async (action: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      console.error("Blackjack setup failed", e);
      setError("Couldn't reach the table. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const openTable = (code: string) =>
    step(async () => {
      const table = await findGame(code);
      if (!table) return setError("There's no table with that code.");
      setGame(table);
      setGameCode(table.code);
      setMode("join");
      // Left empty: a name filled in here could be someone else's seat.
      setName("");
      setScreen("enter-name");
    });

  const submitName = () => {
    const cleaned = name.trim();
    if (!cleaned) return;
    if (mode === "create") {
      setError(null);
      setScreen("confirm-settings");
      return;
    }
    void step(async () => {
      const table = await findGame(gameCode);
      if (!table) return setError("There's no table with that code.");
      await joinAs(table, cleaned);
    });
  };

  const createTable = () =>
    step(async () => {
      const dealerName = name.trim();
      const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      let code = "";
      do {
        code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
      } while (await findGame(code));

      const table = await run<BlackjackGame>(
        supabase
          .from("blackjack_games")
          .insert([{ code, name: `${dealerName}'s Table`, status: "lobby", remaining_cards: generateDeck(rules.num_decks), settings: rules }])
          .select()
          .single()
      );
      const dealer = await run<BlackjackPlayer>(
        supabase
          .from("blackjack_players")
          .insert([{ game_id: table.id, name: dealerName, is_dealer: true, balance: 999999 }])
          .select()
          .single()
      );
      await run(supabase.from("blackjack_games").update({ dealer_id: dealer.id }).eq("id", table.id));
      sitDown({ ...table, dealer_id: dealer.id }, dealer);
    });

  const leave = () => {
    if (playerId) void setOnline(playerId, false).catch(() => {});
    store.remove(KEY_NAME);
    setName("");
    clearTable();
  };

  // On opening the page: follow an invite, or go back to the table this phone was at.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const params = new URLSearchParams(window.location.search);
    const invite = (params.get("invite") || params.get("code") || "").toUpperCase();
    const savedName = store.get(KEY_NAME);
    const savedCode = store.get(KEY_CODE);
    const savedId = store.get(KEY_PLAYER_ID);

    const codes = recentCodes();
    if (codes.length > 0) {
      run<any[]>(supabase.from("blackjack_games").select("code").in("code", codes))
        .then((rows) => {
          const alive = codes.filter((c) => rows.some((r) => r.code === c));
          store.set(KEY_RECENT, JSON.stringify(alive));
          setRecentGames(alive);
        })
        .catch(() => setRecentGames(codes));
    }

    if (invite) {
      navigate(window.location.pathname, { replace: true });
      setGameCode(invite);
      setMode("join");
      setName(savedName ?? "");
      setScreen("enter-name");
      if (savedName) {
        void step(async () => {
          const table = await findGame(invite);
          if (!table) return setError("There's no table with that code.");
          await joinAs(table, savedName);
        });
      }
      return;
    }

    if (savedCode && savedId && savedName) {
      void step(async () => {
        const table = await findGame(savedCode);
        const me = await run<BlackjackPlayer | null>(
          supabase.from("blackjack_players").select("*").eq("id", savedId).maybeSingle()
        );
        if (table && me && me.game_id === table.id && me.name === savedName) {
          await setOnline(me.id, true);
          sitDown(table, { ...me, is_online: true });
        } else {
          store.remove(KEY_CODE, KEY_PLAYER_ID);
        }
      });
    }
  }, []);

  // -------------------------------------------------------------------------
  // Table actions
  // -------------------------------------------------------------------------

  const logAction = (action_type: string, extra: Record<string, unknown>) =>
    run(supabase.from("blackjack_actions").insert([{ game_id: gameId, action_type, ...extra }]));

  const startBetting = () =>
    play(async () => {
      const reshuffled = await engine.startBetting(gameId!);
      if (reshuffled) say("Shoe reshuffled");
      await refresher.current?.now();
      setScreen("game");
    });

  const cancelRound = () => {
    if (!window.confirm("Call off this round? Every bet still in play goes back to its player.")) return;
    void attempt(() => engine.cancelRound(gameId!));
  };

  const backToLobby = () =>
    attempt(() =>
      run(supabase.from("blackjack_games").update({ status: "lobby" }).eq("id", gameId!).eq("status", "table_idle"))
    );

  const reshuffle = () => {
    if (inRound && !window.confirm("Reshuffle in the middle of a round? The rest of it is dealt from a new shoe.")) return;
    void attempt(async () => {
      await engine.reshuffle(gameId!, "manual");
      say("Shoe reshuffled");
    });
  };

  const changeRules = (updates: Partial<BlackjackSettings>) =>
    attempt(async () => {
      const settings = { ...game!.settings, chips_enabled: chipsEnabled, ...updates };
      setGame((prev) => prev && { ...prev, settings });
      await run(supabase.from("blackjack_games").update({ settings }).eq("id", gameId!));
      if (updates.num_decks) await engine.reshuffle(gameId!, "settings_change", updates.num_decks);
    });

  const reorder = (ids: string[]) =>
    attempt(async () => {
      setGame((prev) => prev && { ...prev, turn_order: ids });
      await run(supabase.from("blackjack_games").update({ turn_order: ids }).eq("id", gameId!));
    });

  const giveChips = (id: string, amount: number) =>
    attempt(async () => {
      await engine.changePlayer(id, (p) => ({
        balance: p.balance + amount,
        total_bought_in: p.total_bought_in + amount,
      }));
      await logAction("buy_in", { player_id: id, amount, details: { approved_by: playerId } });
    });

  const answerChipRequest = (requestId: string, approve: boolean) =>
    attempt(async () => {
      // Claimed before paying, so two taps can't pay twice.
      const [request] = await run<ChipRequest[]>(
        supabase
          .from("blackjack_chip_requests")
          .update({ status: approve ? "approved" : "denied", handled_by: playerId, handled_at: new Date().toISOString() })
          .eq("id", requestId)
          .eq("status", "pending")
          .select()
      );
      if (!request) return;
      if (approve) {
        await engine.changePlayer(request.player_id, (p) => ({
          balance: p.balance + request.amount,
          total_bought_in: p.total_bought_in + request.amount,
        }));
      }
      await logAction(approve ? "chip_approved" : "chip_denied", { player_id: request.player_id, amount: request.amount });
    });

  const requestChips = (amount: number) =>
    attempt(async () => {
      await run(supabase.from("blackjack_chip_requests").insert([{ game_id: gameId, player_id: playerId, amount }]));
      setMenuOpen(false);
      say("Request sent", `Asked the dealer for $${amount}`);
    });

  const toggleSips = (id: string, enabled: boolean) =>
    attempt(() => run(supabase.from("blackjack_players").update({ buy_in_with_sips: enabled }).eq("id", id)));

  const removePlayer = (target: BlackjackPlayer) => {
    if (!window.confirm(`Remove ${target.name} from the table?`)) return;
    void attempt(async () => {
      await run(supabase.from("blackjack_players").delete().eq("id", target.id));
      await run(
        supabase
          .from("blackjack_games")
          .update({ turn_order: (game!.turn_order ?? []).filter((id) => id !== target.id) })
          .eq("id", gameId!)
      );
      await logAction("player_removed", { player_id: playerId, details: { removed_player_name: target.name } });
    });
  };

  const placeBet = (amount: number) =>
    play(async () => {
      if (usesChips(player!, chipsEnabled) && amount > player!.balance) throw new engine.MoveError("Not enough chips");
      await run(supabase.from("blackjack_players").update({ current_bet: amount, has_placed_bet: true }).eq("id", playerId!));
      await logAction("bet_placed", { round_id: roundId, player_id: playerId, amount });
    });

  const toggleSound = (enabled: boolean) => {
    setSoundEnabled(enabled);
    store.set(KEY_SOUND, String(enabled));
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl(game!.code));
      say("Invite link copied");
    } catch {
      say("Couldn't copy the link");
    }
  };

  // -------------------------------------------------------------------------
  // Turns
  // -------------------------------------------------------------------------

  const myHands = hands.filter((h) => h.player_id === playerId);
  const turnHand = status === "playing" ? hands.find((h) => h.is_active && h.status === "active") : undefined;
  const myTurn = !!turnHand && turnHand.player_id === playerId;

  useEffect(() => {
    if (!myTurn || !soundEnabled) return;
    turnSound.current ??= new Audio("/notification.mp3");
    turnSound.current.currentTime = 0;
    turnSound.current.play().catch(() => {});
    // soundEnabled is left out: turning sound on shouldn't play it.
  }, [myTurn]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  if (screen === "enter-name") {
    return (
      <EnterNameScreen
        mode={mode}
        gameCode={gameCode}
        name={name}
        setName={setName}
        loading={loading}
        error={error}
        onSubmit={submitName}
        onBack={() => {
          setError(null);
          setScreen("join-create");
        }}
      />
    );
  }

  if (screen === "confirm-settings") {
    return (
      <ConfirmSettingsScreen
        settings={rules}
        onChange={(updates) => setRules((prev) => ({ ...prev, ...updates }))}
        loading={loading}
        error={error}
        onConfirm={createTable}
        onBack={() => setScreen("enter-name")}
      />
    );
  }

  if (!atTable || !game || !player) {
    return (
      <JoinCreateScreen
        gameCode={gameCode}
        setGameCode={setGameCode}
        recentGames={recentGames}
        loading={loading}
        error={error}
        onJoinGame={() => void openTable(gameCode)}
        onCreateGame={() => {
          setError(null);
          setMode("create");
          setScreen("enter-name");
        }}
        onRecentGameSelect={(code) => void openTable(code)}
      />
    );
  }

  const nameOf = (id?: string) => players.find((p) => p.id === id)?.name ?? "a player";
  const note = (text: ReactNode) => (
    <p role="status" className="py-2 text-center text-sm text-white/60">{text}</p>
  );
  const big = "min-h-14 flex-1 text-base";

  const dealerActions = () => {
    if (!inRound) {
      const seated = players.some((p) => !p.is_dealer);
      return (
        <div className="flex gap-3">
          {screen === "game" && status === "table_idle" && (
            <TermButton className="min-h-14" onClick={() => void backToLobby()}>Lobby</TermButton>
          )}
          <TermButton primary className={big} disabled={!seated || busy} onClick={() => void startBetting()}>
            {screen === "lobby" ? "Start betting" : "Next round"}
          </TermButton>
        </div>
      );
    }
    const anyBets = players.some((p) => !p.is_dealer && p.has_placed_bet);
    const text =
      status === "betting" ? "Waiting for bets..."
      : status === "dealing" ? "Dealing..."
      : status === "insurance" ? "Waiting for insurance decisions..."
      : turnHand ? `${nameOf(turnHand.player_id)}'s turn`
      : "Playing your hand...";
    return (
      <>
        {note(text)}
        <div className="flex gap-3">
          <TermButton className="flex-1" onClick={cancelRound}>Call off round</TermButton>
          {status === "betting" && (
            <TermButton primary className="flex-1" disabled={!anyBets || busy} onClick={() => void play(() => engine.dealCards(game.id))}>
              Deal cards
            </TermButton>
          )}
          {turnHand && (
            <TermButton className="flex-1" disabled={busy} onClick={() => void play(() => engine.stand(game.id, turnHand.player_id))}>
              Stand for {nameOf(turnHand.player_id)}
            </TermButton>
          )}
        </div>
      </>
    );
  };

  const playerActions = () => {
    const chips = usesChips(player, chipsEnabled);
    if (screen === "lobby") return note("Waiting for the dealer to start...");
    if (status === "betting") {
      if (player.has_placed_bet) return note(`You bet ${formatBet(player.current_bet, player, chipsEnabled)}. Waiting for the others...`);
      if (chips && player.balance < 1) {
        return (
          <TermButton primary className="min-h-14 w-full" onClick={() => setMenuOpen(true)}>
            You're out of chips. Ask for more
          </TermButton>
        );
      }
      const options = (game.settings.bet_increments || [1, 2, 5, 10, 25]).filter((v) => !chips || v <= player.balance);
      const bet = options.includes(selectedBet) ? selectedBet : options[options.length - 1];
      return (
        <div className="space-y-3">
          <Segments
            label="Your bet"
            options={options.map((value) => ({ value, label: chips ? `$${value}` : String(value) }))}
            value={bet}
            onChange={setSelectedBet}
          />
          <TermButton primary className="min-h-14 w-full text-base" disabled={busy} onClick={() => void placeBet(bet)}>
            Bet {formatBet(bet, player, chipsEnabled)}
          </TermButton>
        </div>
      );
    }
    if (status === "insurance") {
      const hand = myHands.find((h) => h.hand_index === 0);
      const cost = hand ? Math.floor(hand.bet_amount / 2) : 0;
      if (!hand || cost < 1 || insuranceAnswers[hand.id]) return note("Waiting for insurance decisions...");
      const decide = (take: boolean) => void play(() => engine.decideInsurance(game.id, player.id, take));
      return (
        <>
          {note("The dealer shows an ace. Insurance pays 2 to 1 if they have blackjack.")}
          <div className="flex gap-3">
            <TermButton className={big} disabled={busy} onClick={() => decide(false)}>No insurance</TermButton>
            <TermButton primary className={big} disabled={busy || (chips && player.balance < cost)} onClick={() => decide(true)}>
              Insure {formatBet(cost, player, chipsEnabled)}
            </TermButton>
          </div>
        </>
      );
    }
    if (myTurn && turnHand) {
      const affordable = !chips || player.balance >= turnHand.bet_amount;
      const fresh = turnHand.cards.length === 2;
      const canSplit = game.settings.split_enabled && canSplitCards(turnHand.cards) && myHands.length <= game.settings.max_splits;
      return (
        <div className="grid grid-cols-2 gap-3">
          <TermButton primary className={big} disabled={busy} onClick={() => void play(() => engine.hit(game.id, player.id))}>Hit</TermButton>
          <TermButton className={big} disabled={busy} onClick={() => void play(() => engine.stand(game.id, player.id))}>Stand</TermButton>
          {fresh && game.settings.double_down_enabled && (
            <TermButton className={big} disabled={busy || !affordable} onClick={() => void play(() => engine.doubleDown(game.id, player.id))}>Double</TermButton>
          )}
          {canSplit && (
            <TermButton className={big} disabled={busy || !affordable} onClick={() => void play(() => engine.split(game.id, player.id))}>Split</TermButton>
          )}
        </div>
      );
    }
    if (status === "dealing") return note("Dealing...");
    if (turnHand) return note(`${nameOf(turnHand.player_id)}'s turn...`);
    if (cardsOut) return note("Dealer's turn...");
    return note("Waiting for the next round...");
  };

  return (
    <>
      <TableShell
        code={game.code}
        player={player}
        chipsEnabled={chipsEnabled}
        onOpenMenu={() => setMenuOpen(true)}
        actions={isDealer ? dealerActions() : playerActions()}
      >
        {screen === "lobby" ? (
          <LobbyScreen
            game={game}
            player={player}
            players={players}
            chipRequests={chipRequests}
            onAnswerChipRequest={answerChipRequest}
            onGiveChips={giveChips}
            onReorder={reorder}
          />
        ) : isDealer ? (
          <DealerGameView
            game={game}
            players={players}
            hands={hands}
            chipRequests={chipRequests}
            onAnswerChipRequest={answerChipRequest}
            onReshuffle={reshuffle}
          />
        ) : (
          <PlayerGameView game={game} player={player} hands={myHands} />
        )}
      </TableShell>
      <TableMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        game={game}
        player={player}
        players={players}
        inRound={inRound}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        onCopyInvite={() => void copyInvite()}
        onRequestChips={(amount) => void requestChips(amount)}
        onChangeRules={(updates) => void changeRules(updates)}
        onToggleSips={(id, enabled) => void toggleSips(id, enabled)}
        onRemovePlayer={removePlayer}
        onLeave={leave}
      />
    </>
  );
};

export default Blackjack;
