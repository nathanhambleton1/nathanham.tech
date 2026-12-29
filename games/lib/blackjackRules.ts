/** Placeholder for the dealer's face-down card in blackjack_games.dealer_hand. */
export const HIDDEN_CARD = "__HIDDEN__";

export function generateDeck(numDecks: number): string[] {
  const deck: string[] = [];
  for (let i = 0; i < numDecks; i++) {
    for (const suit of ["S", "H", "D", "C"]) {
      for (const rank of ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]) {
        deck.push(`${rank}${suit}`);
      }
    }
  }
  return shuffle(deck);
}

export function shuffle(cards: string[]): string[] {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const cardRank = (card: string) => card.slice(0, -1);

/** Face-down cards count as nothing. */
export function calculateHandValue(cards: string[]): { value: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card === HIDDEN_CARD) continue;
    const rank = cardRank(card);
    if (rank === "A") {
      aces++;
      total += 11;
    } else if (["K", "Q", "J"].includes(rank)) {
      total += 10;
    } else {
      total += parseInt(rank, 10);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { value: total, soft: aces > 0 };
}

export const isBlackjackHand = (cards: string[]) =>
  cards.length === 2 && !cards.includes(HIDDEN_CARD) && calculateHandValue(cards).value === 21;

export function canSplitCards(cards: string[]): boolean {
  if (cards?.length !== 2) return false;
  const [a, b] = cards.map((c) => (["10", "J", "Q", "K"].includes(cardRank(c)) ? "10" : cardRank(c)));
  return a === b;
}

/** Players in dealing order. Anyone missing from the saved order (late joiners) goes last. */
export function orderPlayers<T extends { id: string }>(turnOrder: string[] | null, players: T[]): T[] {
  const order = turnOrder ?? [];
  return [
    ...order.map((id) => players.find((p) => p.id === id)).filter((p): p is T => !!p),
    ...players.filter((p) => !order.includes(p.id)),
  ];
}

export type HandResult = "win" | "loss" | "push" | "blackjack";

/** Payouts include the stake, which was taken from the balance when the bet was made. */
export function settleHand(
  hand: { cards: string[]; status: string; bet_amount: number; insurance_bet: number },
  dealerCards: string[],
  blackjackPayout: number
): { result: HandResult; payout: number; insurancePayout: number } {
  const bet = hand.bet_amount;
  const player = calculateHandValue(hand.cards).value;
  const dealer = calculateHandValue(dealerCards).value;
  const dealerBlackjack = isBlackjackHand(dealerCards);
  // Insurance pays 2:1, plus the insurance bet itself.
  const insurancePayout = dealerBlackjack ? (hand.insurance_bet || 0) * 3 : 0;

  let result: HandResult;
  if (hand.status === "busted" || player > 21) result = "loss";
  else if (hand.status === "blackjack") result = dealerBlackjack ? "push" : "blackjack";
  // A dealer blackjack beats every other hand, including a 21.
  else if (dealerBlackjack) result = "loss";
  else if (dealer > 21 || player > dealer) result = "win";
  else result = player < dealer ? "loss" : "push";

  const payout =
    result === "blackjack" ? Math.floor(bet * (1 + blackjackPayout))
    : result === "win" ? bet * 2
    : result === "push" ? bet
    : 0;
  return { result, payout, insurancePayout };
}
