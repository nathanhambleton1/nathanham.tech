export interface BlackjackSettings {
  num_decks: number;
  hit_on_soft_17: boolean;
  blackjack_payout: number;
  insurance_enabled: boolean;
  double_down_enabled: boolean;
  split_enabled: boolean;
  max_splits: number;
  min_bet: number;
  max_bet: number;
  bet_increments: number[];
  chips_enabled: boolean;
}

export type GameStatus =
  | "lobby" | "betting" | "dealing" | "insurance" | "playing"
  | "dealer_turn" | "resolving" | "finished" | "table_idle";

export interface BlackjackGame {
  id: string;
  code: string;
  name: string;
  status: GameStatus;
  dealer_id: string | null;
  current_round_id: string | null;
  remaining_cards: string[];
  dealer_hand: string[];
  dealer_status: string;
  turn_order: string[];
  settings: BlackjackSettings;
  updated_at: string;
}

export interface BlackjackPlayer {
  id: string;
  game_id: string;
  name: string;
  is_dealer: boolean;
  is_online: boolean;
  balance: number;
  buy_in_with_sips: boolean;
  sips_owed: number;
  current_bet: number;
  has_placed_bet: boolean;
  hands_played: number;
  hands_won: number;
  hands_lost: number;
  hands_pushed: number;
  blackjacks: number;
  busts: number;
  times_hit: number;
  times_stood: number;
  times_doubled: number;
  times_split: number;
  times_insurance: number;
  total_wagered: number;
  total_won: number;
  total_lost: number;
  biggest_win: number;
  biggest_bet: number;
  current_streak: number;
  best_streak: number;
  worst_streak: number;
}

export interface ChipRequest {
  id: string;
  player_id: string;
  amount: number;
  status: string;
}

export interface BlackjackHand {
  id: string;
  round_id: string;
  player_id: string;
  hand_index: number;
  cards: string[];
  bet_amount: number;
  insurance_bet: number;
  status: string;
  is_active: boolean;
  result: string | null;
  payout: number;
}

export type InsuranceAnswers = Record<string, "taken" | "declined">;

type Money = Pick<BlackjackPlayer, "buy_in_with_sips">;

export const usesChips = (p: Money, chipsEnabled: boolean) => chipsEnabled && !p.buy_in_with_sips;

export const formatBet = (amount: number, p: Money, chipsEnabled: boolean) =>
  usesChips(p, chipsEnabled) ? `$${amount}` : p.buy_in_with_sips ? `${amount} sips` : `${amount}`;

export const formatNet = (net: number, p: Money, chipsEnabled: boolean) =>
  `${net > 0 ? "+" : net < 0 ? "-" : ""}${formatBet(Math.abs(net), p, chipsEnabled)}`;

/** What the player has at this table, in words. */
export const formatStanding = (p: BlackjackPlayer, chipsEnabled: boolean) =>
  p.buy_in_with_sips ? `owes ${p.sips_owed || 0} sips` : chipsEnabled ? `$${p.balance}` : "cards only";

/** The result of a hand without its stake: a $5 win is +5, not the $10 handed back. */
export const handNet = (hand: BlackjackHand) => (hand.result ? hand.payout - hand.bet_amount : 0);
