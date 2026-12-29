import supabase from "./drunkSupabase";

/** Runs one refresh at a time, so a slow older answer can't replace a newer one. */
export interface Refresher {
  /** Refresh immediately. If one is already running, another follows it. */
  now: () => Promise<void>;
  /** Refresh in a moment, folding a burst of changes into one refresh. */
  soon: () => void;
  stop: () => void;
}

const BURST_MS = 80;
// A request can hang when a phone sleeps. After this long, stop waiting for it.
export const STALLED_MS = 8000;

export function createRefresher(run: () => Promise<void>): Refresher {
  let current: Promise<void> | null = null;
  let startedAt = 0;
  let again = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const now = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    if (current && Date.now() - startedAt < STALLED_MS) {
      again = true;
      return current;
    }
    again = false;
    startedAt = Date.now();
    const mine: Promise<void> = run()
      .catch((e) => console.warn("Refresh failed", e))
      .then(() => {
        if (current !== mine) return;
        current = null;
        if (again) return now();
      });
    current = mine;
    return mine;
  };

  return {
    now,
    soon: () => {
      if (stopped || timer) return;
      timer = setTimeout(() => {
        timer = null;
        void now();
      }, BURST_MS);
    },
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

let watchCount = 0;

type LiveTable =
  | "games"
  | "players"
  | "money_events"
  | "sip_events"
  | "blackjack_games"
  | "blackjack_players"
  | "blackjack_actions"
  | "blackjack_chip_requests"
  | "blackjack_hands";

/** The column that holds the id being watched, where it isn't game_id. */
const ID_COLUMN: Partial<Record<LiveTable, string>> = {
  games: "id",
  blackjack_games: "id",
  // Hands belong to a round, so they are watched by round id.
  blackjack_hands: "round_id",
};

/**
 * Calls onChange when any of these tables changes for this game. The tables must
 * be in the supabase_realtime publication (supabase/drunkopoly_realtime.sql and
 * supabase/blackjack_realtime.sql); until they are, this stays silent and the regular refresh does the work.
 * Returns a function that stops listening.
 */
export function watchGame(
  name: string,
  gameId: string,
  tables: LiveTable[],
  onChange: (change?: { table: string; eventType: string; new: any }) => void
): () => void {
  // Closing a channel takes a moment, and reusing its name before then fails.
  let channel = supabase.channel(`${name}-${gameId}-${++watchCount}`);
  for (const table of tables) {
    const filter = `${ID_COLUMN[table] ?? "game_id"}=eq.${gameId}`;
    for (const event of ["INSERT", "UPDATE"] as const) {
      channel = channel.on(
        "postgres_changes" as any,
        { event, schema: "public", table, filter },
        onChange
      );
    }
  }
  // Also refresh on every (re)connect, to pick up anything missed while offline.
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") onChange();
  });
  return () => {
    void supabase.removeChannel(channel);
  };
}
