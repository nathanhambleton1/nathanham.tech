import supabase from "./drunkSupabase";
import {
  HIDDEN_CARD,
  calculateHandValue,
  canSplitCards,
  cardRank,
  generateDeck,
  isBlackjackHand,
  orderPlayers,
  settleHand,
  shuffle,
} from "./blackjackRules";

// Every move loads the table first. The page's own copy can be a moment old,
// and dealing from an old copy of the shoe deals the same card twice.

const DEAL_MS = 1000;
const DEALER_DRAW_MS = 700;
const RESHUFFLE_BELOW = 0.25;

/** Statuses during which cards are on the table. */
export const ROUND_STATUSES = ["dealing", "insurance", "playing", "dealer_turn", "resolving"];

/** An error whose message is meant for the player. */
export class MoveError extends Error {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Supabase reports failures in the response instead of throwing. */
export async function run<T = any>(query: PromiseLike<{ data: any; error: any }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export const loadGame = (gameId: string) =>
  run(supabase.from("blackjack_games").select("*").eq("id", gameId).single());

export const loadPlayers = (gameId: string) =>
  run<any[]>(
    supabase
      .from("blackjack_players")
      .select("*")
      .eq("game_id", gameId)
      .order("seat_position", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
  );

export const loadHands = (roundId: string) =>
  run<any[]>(
    supabase.from("blackjack_hands").select("*").eq("round_id", roundId).order("hand_index", { ascending: true })
  );

async function loadTable(gameId: string) {
  const [game, players] = await Promise.all([loadGame(gameId), loadPlayers(gameId)]);
  const hands = game.current_round_id ? await loadHands(game.current_round_id) : [];
  return { game, players, hands };
}

const logActions = (rows: any[]) =>
  rows.length ? run(supabase.from("blackjack_actions").insert(rows)) : Promise.resolve(null);

/**
 * Change the game only if it is still in one of these statuses (and this round).
 * Returns false when someone else already moved it on.
 */
async function moveGame(gameId: string, from: string[], patch: any, roundId?: string): Promise<boolean> {
  let query = supabase
    .from("blackjack_games")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", gameId)
    .in("status", from);
  if (roundId) query = query.eq("current_round_id", roundId);
  const rows = await run<any[]>(query.select("id"));
  return rows.length > 0;
}

/** Update a player, retrying if their balance changed in between (chips given mid-hand). */
export async function changePlayer(playerId: string, change: (p: any) => any): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const p = await run(supabase.from("blackjack_players").select("*").eq("id", playerId).maybeSingle());
    if (!p) return;
    const rows = await run<any[]>(
      supabase
        .from("blackjack_players")
        .update(change(p))
        .eq("id", playerId)
        .eq("balance", p.balance)
        .select("id")
    );
    if (rows.length > 0) return;
  }
  throw new Error("Could not update the player");
}

const tracksChips = (game: any, p: any) => (game.settings?.chips_enabled ?? true) && !p.buy_in_with_sips;

/** Every card face up or face down on the table. */
const cardsInPlay = (hands: any[], dealer: string[]) => [...hands.flatMap((h) => h.cards), ...dealer];

/** Take the next card. An empty shoe is refilled with the used cards that aren't on the table. */
function takeCard(shoe: { deck: string[]; discard: string[] }, inPlay: string[], numDecks: number): string {
  if (shoe.deck.length === 0) {
    const used = shoe.discard.length > 0 ? [...shoe.discard] : generateDeck(numDecks);
    for (const card of inPlay) {
      const at = used.indexOf(card);
      if (at >= 0) used.splice(at, 1);
    }
    if (used.length === 0) throw new MoveError("No cards left in the shoe");
    shoe.deck = shuffle(used);
    shoe.discard = [...inPlay];
  }
  const card = shoe.deck.pop()!;
  shoe.discard.push(card);
  return card;
}

const shoeOf = (game: any) => ({
  deck: [...(game.remaining_cards || [])] as string[],
  discard: [...(game.discard_pile || [])] as string[],
});

const shoePatch = (shoe: { deck: string[]; discard: string[] }) => ({
  remaining_cards: shoe.deck,
  discard_pile: shoe.discard,
});

async function hiddenCard(roundId: string): Promise<string> {
  const row = await run(
    supabase
      .from("blackjack_actions")
      .select("card")
      .eq("round_id", roundId)
      .eq("action_type", "card_dealt_dealer_hidden")
      .limit(1)
      .maybeSingle()
  );
  if (!row?.card) throw new Error("The dealer's face-down card is missing");
  return row.card;
}

// ---------------------------------------------------------------------------
// Dealer
// ---------------------------------------------------------------------------

export async function reshuffle(gameId: string, reason: string, numDecks?: number): Promise<void> {
  const game = await loadGame(gameId);
  await run(
    supabase
      .from("blackjack_games")
      .update({
        remaining_cards: generateDeck(numDecks ?? game.settings.num_decks),
        discard_pile: [],
        last_reshuffle_at: new Date().toISOString(),
      })
      .eq("id", gameId)
  );
  await logActions([
    { game_id: gameId, round_id: game.current_round_id, action_type: "shoe_reshuffled", details: { reason } },
  ]);
}

/** Open betting on a new round. Returns whether the shoe was reshuffled first. */
export async function startBetting(gameId: string): Promise<boolean> {
  const game = await loadGame(gameId);
  if (!["lobby", "table_idle", "finished"].includes(game.status)) {
    throw new MoveError("A round is already in progress");
  }
  const low = (game.remaining_cards || []).length < game.settings.num_decks * 52 * RESHUFFLE_BELOW;
  if (low) await reshuffle(gameId, "auto_low_cards_before_round");

  const [round] = await Promise.all([
    run(
      supabase
        .from("blackjack_rounds")
        .insert([{ game_id: gameId, status: "betting", betting_started_at: new Date().toISOString() }])
        .select()
        .single()
    ),
    // Clear the last round's bets before betting opens, or they count as new ones.
    run(supabase.from("blackjack_players").update({ current_bet: 0, has_placed_bet: false }).eq("game_id", gameId)),
  ]);
  await moveGame(gameId, [game.status], {
    status: "betting",
    current_round_id: round.id,
    dealer_hand: [],
    dealer_visible_card: null,
    dealer_status: "waiting",
    current_turn_index: null,
  });
  await logActions([{ game_id: gameId, round_id: round.id, action_type: "round_started" }]);
  return low;
}

export async function dealCards(gameId: string): Promise<void> {
  // Closing betting first means only one deal can start, and no bet slips in late.
  if (!(await moveGame(gameId, ["betting"], { status: "dealing" }))) return;

  const { game, players } = await loadTable(gameId);
  const roundId: string = game.current_round_id;
  const bettors = orderPlayers(
    game.turn_order,
    players.filter((p) => !p.is_dealer && p.has_placed_bet && p.current_bet > 0)
  );
  if (bettors.length === 0) {
    await moveGame(gameId, ["dealing"], { status: "betting" }, roundId);
    throw new MoveError("No players have placed bets");
  }

  const shoe = shoeOf(game);
  if (shoe.deck.length < bettors.length * 2 + 2) {
    shoe.deck = generateDeck(game.settings.num_decks);
    shoe.discard = [];
  }

  const [hands] = await Promise.all([
    run<any[]>(
      supabase
        .from("blackjack_hands")
        .insert(
          bettors.map((p) => ({
            round_id: roundId,
            player_id: p.id,
            hand_index: 0,
            cards: [],
            bet_amount: p.current_bet,
            status: "active",
            is_active: false,
          }))
        )
        .select()
    ),
    ...bettors
      .filter((p) => tracksChips(game, p))
      .map((p) => changePlayer(p.id, (now) => ({ balance: now.balance - p.current_bet }))),
  ]);
  const handOf = (playerId: string) => hands.find((h) => h.player_id === playerId);

  const dealer: string[] = [];
  let sequence = 1;
  const inPlay = () => cardsInPlay(hands, dealer);
  const updateGame = async (patch: any) => {
    // The dealer can cancel the round while cards are going out.
    if (!(await moveGame(gameId, ["dealing"], patch, roundId))) throw new MoveError("The round was cancelled");
  };
  const log = (action_type: string, card: string, hand?: any) =>
    logActions([
      {
        game_id: gameId,
        round_id: roundId,
        player_id: hand?.player_id ?? null,
        hand_id: hand?.id ?? null,
        action_type,
        card,
        sequence_number: sequence++,
      },
    ]);

  for (const pass of [1, 2]) {
    for (const p of bettors) {
      const hand = handOf(p.id);
      const card = takeCard(shoe, inPlay(), game.settings.num_decks);
      await updateGame(shoePatch(shoe));
      hand.cards = [...hand.cards, card];
      hand.status = isBlackjackHand(hand.cards) ? "blackjack" : "active";
      await Promise.all([
        run(supabase.from("blackjack_hands").update({ cards: hand.cards, status: hand.status }).eq("id", hand.id)),
        log("card_dealt_player", card, hand),
        wait(DEAL_MS),
      ]);
    }

    const card = takeCard(shoe, inPlay(), game.settings.num_decks);
    dealer.push(card);
    if (pass === 1) {
      await Promise.all([
        updateGame({ ...shoePatch(shoe), dealer_hand: [card], dealer_visible_card: card }),
        log("card_dealt_dealer", card),
        wait(DEAL_MS),
      ]);
    } else {
      // Saved before the round moves on: insurance and the dealer's turn need it.
      await log("card_dealt_dealer_hidden", card);
    }
  }

  const offerInsurance = game.settings.insurance_enabled && cardRank(dealer[0]) === "A";
  await run(
    supabase
      .from("blackjack_rounds")
      .update({ status: "playing", dealing_started_at: new Date().toISOString() })
      .eq("id", roundId)
  );
  await updateGame({
    ...shoePatch(shoe),
    dealer_hand: [dealer[0], HIDDEN_CARD],
    status: offerInsurance ? "insurance" : "playing",
  });
  if (!offerInsurance) await advanceTurn(gameId);
}

/** Insurance decisions are in: end the round on a dealer blackjack, or play on. */
export async function resolveInsurance(gameId: string): Promise<void> {
  const { game } = await loadTable(gameId);
  if (game.status !== "insurance") return;
  const hole = await hiddenCard(game.current_round_id);
  if (isBlackjackHand([game.dealer_hand[0], hole])) {
    await playDealer(gameId, "insurance");
  } else if (await moveGame(gameId, ["insurance"], { status: "playing" }, game.current_round_id)) {
    await advanceTurn(gameId);
  }
}

/** Call off a round that can't finish (a player or the dealer lost their connection) and return bets. */
export async function cancelRound(gameId: string): Promise<void> {
  const { game, hands } = await loadTable(gameId);
  const roundId = game.current_round_id;
  if (!(await moveGame(gameId, ["betting", ...ROUND_STATUSES], { status: "table_idle", current_turn_index: null }, roundId))) {
    return;
  }
  await run(supabase.from("blackjack_players").update({ current_bet: 0, has_placed_bet: false }).eq("game_id", gameId));
  await Promise.all(
    hands
      .filter((h) => !h.result)
      .map(async (h) => {
        const claimed = await run<any[]>(
          supabase
            .from("blackjack_hands")
            .update({ result: "push", payout: h.bet_amount, is_active: false })
            .eq("id", h.id)
            .is("result", null)
            .select("id")
        );
        if (claimed.length === 0) return;
        await changePlayer(h.player_id, (p) =>
          tracksChips(game, p) ? { balance: p.balance + h.bet_amount + (h.insurance_bet || 0) } : { balance: p.balance }
        );
      })
  );
  await run(
    supabase
      .from("blackjack_rounds")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", roundId)
  );
  await logActions([{ game_id: gameId, round_id: roundId, action_type: "round_ended", details: { cancelled: true } }]);
}

// ---------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------

/** Give the turn to the next hand still to play, or to the dealer when there is none. */
async function advanceTurn(gameId: string): Promise<void> {
  const { game, players, hands } = await loadTable(gameId);
  if (game.status !== "playing") return;
  if (hands.some((h) => h.is_active && h.status === "active")) return;

  const order = orderPlayers(game.turn_order, players.filter((p) => !p.is_dealer));
  for (let i = 0; i < order.length; i++) {
    const next = hands.find((h) => h.player_id === order[i].id && h.status === "active");
    if (!next) continue;
    await Promise.all([
      run(supabase.from("blackjack_hands").update({ is_active: true }).eq("id", next.id).eq("status", "active")),
      moveGame(gameId, ["playing"], { current_turn_index: i }, game.current_round_id),
    ]);
    return;
  }
  await playDealer(gameId, "playing");
}

async function playDealer(gameId: string, from: string): Promise<void> {
  if (!(await moveGame(gameId, [from], { status: "dealer_turn", current_turn_index: null }))) return;
  await finishRound(gameId);
}

/**
 * Pick up a round that stopped because the phone running it was locked or lost
 * its connection. `seenAt` is the game's updated_at from when it stopped moving.
 */
export async function resumeRound(gameId: string, seenAt: string): Promise<void> {
  const game = await loadGame(gameId);
  if (game.updated_at !== seenAt) return;
  if (game.status === "playing") await advanceTurn(gameId);
  else if (["dealer_turn", "resolving"].includes(game.status)) await finishRound(gameId);
}

/**
 * Play out the dealer's hand from wherever it is, and pay. Every step checks that
 * nobody else has touched the game since the last one, so if two screens end up
 * here only one carries on.
 */
async function finishRound(gameId: string): Promise<void> {
  const { game, players, hands } = await loadTable(gameId);
  const roundId: string = game.current_round_id;
  let stamp: string = game.updated_at;
  const step = async (patch: any): Promise<boolean> => {
    const rows = await run<any[]>(
      supabase
        .from("blackjack_games")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", gameId)
        .eq("updated_at", stamp)
        .in("status", ["dealer_turn", "resolving"])
        .select("updated_at")
    );
    if (rows.length === 0) return false;
    stamp = rows[0].updated_at;
    return true;
  };

  const shoe = shoeOf(game);
  const dealer: string[] = [...game.dealer_hand];
  let hits = Math.max(0, dealer.length - 2);

  if (game.status === "dealer_turn") {
    if (dealer[1] === HIDDEN_CARD) {
      dealer[1] = await hiddenCard(roundId);
      if (!(await step({ dealer_hand: dealer }))) return;
      await Promise.all([
        logActions([{ game_id: gameId, round_id: roundId, action_type: "dealer_reveal", card: dealer[1] }]),
        wait(DEALER_DRAW_MS),
      ]);
    }

    // Only draw if a hand is still waiting on the dealer's total.
    const contested = hands.some((h) => h.status !== "busted" && h.status !== "blackjack");
    let total = calculateHandValue(dealer);
    while (contested && (total.value < 17 || (total.value === 17 && total.soft && game.settings.hit_on_soft_17))) {
      const card = takeCard(shoe, cardsInPlay(hands, dealer), game.settings.num_decks);
      dealer.push(card);
      hits++;
      total = calculateHandValue(dealer);
      if (!(await step({ ...shoePatch(shoe), dealer_hand: dealer }))) return;
      await Promise.all([
        logActions([{ game_id: gameId, round_id: roundId, action_type: "dealer_hit", card }]),
        wait(DEALER_DRAW_MS),
      ]);
    }
  }

  const busted = calculateHandValue(dealer).value > 21;
  const dealerStatus = busted ? "busted" : isBlackjackHand(dealer) ? "blackjack" : "stood";
  if (!(await step({ status: "resolving", dealer_status: dealerStatus }))) return;
  await payOut(game, players, hands, dealer, hits);
  await step({ status: "table_idle" });
}

async function payOut(game: any, players: any[], hands: any[], dealerCards: string[], dealerHits: number) {
  const roundId = game.current_round_id;
  const dealerValue = calculateHandValue(dealerCards).value;
  const dealerBusted = dealerValue > 21;
  const dealerBlackjack = isBlackjackHand(dealerCards);
  const settled = hands
    .filter((h) => !h.result)
    .map((hand) => ({ hand, ...settleHand(hand, dealerCards, game.settings.blackjack_payout) }));

  const streak = (p: any, won: boolean | null) => {
    if (won === null) p.current_streak = 0;
    else p.current_streak = won ? Math.max(1, p.current_streak + 1) : Math.min(-1, p.current_streak - 1);
    p.best_streak = Math.max(p.best_streak, p.current_streak);
    p.worst_streak = Math.min(p.worst_streak, p.current_streak);
  };

  const playerStats = (before: any) => {
    const p = { ...before, current_bet: 0, has_placed_bet: false };
    const chips = tracksChips(game, p);
    for (const { hand, result, payout, insurancePayout } of settled.filter((s) => s.hand.player_id === p.id)) {
      const bet = hand.bet_amount;
      const insurance = hand.insurance_bet || 0;
      const won = result === "win" || result === "blackjack";
      const lost = result === "loss";
      p.hands_played += 1;
      if (won) p.hands_won += 1;
      else if (lost) p.hands_lost += 1;
      else p.hands_pushed += 1;
      streak(p, won ? true : lost ? false : null);
      if (result === "blackjack") p.blackjacks += 1;
      if (hand.status === "busted" || calculateHandValue(hand.cards).value > 21) p.busts += 1;

      if (chips) {
        p.balance += payout + insurancePayout;
        p.total_wagered += bet + insurance;
        p.biggest_bet = Math.max(p.biggest_bet, bet);
        if (won) {
          p.total_won += payout - bet;
          p.biggest_win = Math.max(p.biggest_win, payout - bet);
        }
        if (lost) p.total_lost += bet;
        if (dealerBlackjack) p.total_won += insurance * 2;
        else p.total_lost += insurance;
      }
      if (p.buy_in_with_sips) {
        p.sips_owed = (p.sips_owed || 0) + (lost ? bet : 0) + (dealerBlackjack ? 0 : insurance);
      }
    }
    return p;
  };

  const dealerStats = (before: any) => {
    const d = { ...before };
    d.times_hit += dealerHits;
    if (dealerBusted) d.busts += 1;
    else d.times_stood += 1;
    if (dealerBlackjack) d.blackjacks += 1;
    for (const { hand, result, payout } of settled) {
      const p = players.find((x) => x.id === hand.player_id);
      if (!p || !tracksChips(game, p)) continue;
      const bet = hand.bet_amount;
      const insurance = hand.insurance_bet || 0;
      d.hands_played += 1;
      d.total_wagered += bet + insurance;
      d.biggest_bet = Math.max(d.biggest_bet, bet);
      if (result === "loss") {
        d.hands_won += 1;
        d.total_won += bet;
        d.biggest_win = Math.max(d.biggest_win, bet);
        streak(d, true);
      } else if (result === "push") {
        d.hands_pushed += 1;
        streak(d, null);
      } else {
        d.hands_lost += 1;
        d.total_lost += payout - bet;
        streak(d, false);
      }
      if (dealerBlackjack) d.total_lost += insurance * 2;
      else d.total_won += insurance;
    }
    return d;
  };

  const statColumns = [
    "balance", "sips_owed", "current_bet", "has_placed_bet",
    "hands_played", "hands_won", "hands_lost", "hands_pushed", "blackjacks", "busts",
    "times_hit", "times_stood", "total_wagered", "total_won", "total_lost",
    "biggest_win", "biggest_bet", "current_streak", "best_streak", "worst_streak",
  ];
  const statsOnly = (p: any) => Object.fromEntries(statColumns.map((c) => [c, p[c]]));

  const playedIds = [...new Set(settled.map((s) => s.hand.player_id))];
  const dealerPlayer = players.find((p) => p.is_dealer);
  await Promise.all([
    ...settled.map(({ hand, result, payout }) =>
      run(supabase.from("blackjack_hands").update({ result, payout, is_active: false }).eq("id", hand.id))
    ),
    ...playedIds.map((id) => changePlayer(id, (p) => statsOnly(playerStats(p)))),
    ...(dealerPlayer ? [changePlayer(dealerPlayer.id, (p) => statsOnly(dealerStats(p)))] : []),
  ]);

  // The log and history don't affect play, so a failure here must not hold up the table.
  await Promise.all([
    logActions([
      {
        game_id: game.id, round_id: roundId, player_id: null, hand_id: null,
        action_type: dealerBusted ? "dealer_bust" : dealerBlackjack ? "dealer_blackjack" : "dealer_stand",
        amount: null, details: { final_value: dealerValue },
      },
      ...settled.map(({ hand, result, payout }) => ({
        game_id: game.id, round_id: roundId, player_id: hand.player_id, hand_id: hand.id,
        action_type: "payout", amount: payout,
        details: { result, player_value: calculateHandValue(hand.cards).value, dealer_value: dealerValue },
      })),
      ...settled.filter((s) => s.insurancePayout > 0).map(({ hand, insurancePayout }) => ({
        game_id: game.id, round_id: roundId, player_id: hand.player_id, hand_id: hand.id,
        action_type: "insurance_paid", amount: insurancePayout, details: null,
      })),
    ]),
    run(
      supabase.from("blackjack_history").insert(
        settled.map(({ hand, result, payout }) => {
          const value = calculateHandValue(hand.cards).value;
          return {
            game_id: game.id, round_id: roundId, player_id: hand.player_id,
            player_hand: hand.cards, player_value: value,
            dealer_hand: dealerCards, dealer_value: dealerValue,
            bet_amount: hand.bet_amount, payout, result,
            summary: `Player ${value} vs Dealer ${dealerValue} - ${result.charAt(0).toUpperCase()}${result.slice(1)}!`,
          };
        })
      )
    ),
    run(
      supabase
        .from("blackjack_rounds")
        .update({
          status: "completed",
          dealer_final_hand: dealerCards,
          dealer_final_value: dealerValue,
          dealer_busted: dealerBusted,
          dealer_blackjack: dealerBlackjack,
          completed_at: new Date().toISOString(),
        })
        .eq("id", roundId)
    ),
  ]).catch((e) => console.warn("Could not save the round history", e));
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

/** The hand this player may act on now, with the table as it is in the database. */
async function myTurn(gameId: string, playerId: string) {
  const table = await loadTable(gameId);
  const hand = table.hands.find((h) => h.player_id === playerId && h.is_active && h.status === "active");
  if (table.game.status !== "playing" || !hand) return null;
  return { ...table, hand, player: table.players.find((p) => p.id === playerId) };
}

/** Update a hand that is still being played. False if the turn has already ended. */
async function playHand(handId: string, patch: any): Promise<boolean> {
  const rows = await run<any[]>(
    supabase
      .from("blackjack_hands")
      .update(patch)
      .eq("id", handId)
      .eq("status", "active")
      .eq("is_active", true)
      .select("id")
  );
  return rows.length > 0;
}

/** Returns the new total. */
export async function hit(gameId: string, playerId: string): Promise<number | null> {
  const turn = await myTurn(gameId, playerId);
  if (!turn) return null;
  const { game, hands, hand } = turn;
  const shoe = shoeOf(game);
  const card = takeCard(shoe, cardsInPlay(hands, game.dealer_hand), game.settings.num_decks);
  const cards = [...hand.cards, card];
  const { value } = calculateHandValue(cards);
  const busted = value > 21;
  if (!(await moveGame(gameId, ["playing"], shoePatch(shoe), game.current_round_id))) return null;
  if (!(await playHand(hand.id, { cards, status: busted ? "busted" : "active", is_active: !busted }))) return null;
  await Promise.all([
    changePlayer(playerId, (p) => ({ times_hit: p.times_hit + 1 })),
    logActions([
      { game_id: gameId, round_id: game.current_round_id, player_id: playerId, hand_id: hand.id, action_type: "hit", card },
    ]),
  ]);
  if (busted) await advanceTurn(gameId);
  return value;
}

/** Also used by the dealer to stand for a player who has left. */
export async function stand(gameId: string, playerId: string): Promise<void> {
  const turn = await myTurn(gameId, playerId);
  if (!turn) return;
  if (!(await playHand(turn.hand.id, { status: "stood", is_active: false }))) return;
  await Promise.all([
    changePlayer(playerId, (p) => ({ times_stood: p.times_stood + 1 })),
    logActions([
      {
        game_id: gameId, round_id: turn.game.current_round_id, player_id: playerId,
        hand_id: turn.hand.id, action_type: "stand",
      },
    ]),
  ]);
  await advanceTurn(gameId);
}

export async function doubleDown(gameId: string, playerId: string): Promise<void> {
  const turn = await myTurn(gameId, playerId);
  if (!turn || !turn.game.settings.double_down_enabled || turn.hand.cards.length !== 2) return;
  const { game, hands, hand, player } = turn;
  const bet = hand.bet_amount;
  const chips = tracksChips(game, player);
  if (chips && player.balance < bet) throw new MoveError("Not enough chips to double down");

  const shoe = shoeOf(game);
  const card = takeCard(shoe, cardsInPlay(hands, game.dealer_hand), game.settings.num_decks);
  const cards = [...hand.cards, card];
  const busted = calculateHandValue(cards).value > 21;
  if (!(await moveGame(gameId, ["playing"], shoePatch(shoe), game.current_round_id))) return;
  const played = await playHand(hand.id, {
    cards, bet_amount: bet * 2, status: busted ? "busted" : "doubled", is_active: false,
  });
  if (!played) return;
  await Promise.all([
    changePlayer(playerId, (p) => ({
      balance: chips ? p.balance - bet : p.balance,
      current_bet: p.current_bet + bet,
      times_doubled: p.times_doubled + 1,
    })),
    logActions([
      {
        game_id: gameId, round_id: game.current_round_id, player_id: playerId,
        hand_id: hand.id, action_type: "double_down", card, amount: bet,
      },
    ]),
  ]);
  await advanceTurn(gameId);
}

export async function split(gameId: string, playerId: string): Promise<void> {
  const turn = await myTurn(gameId, playerId);
  if (!turn || !turn.game.settings.split_enabled || !canSplitCards(turn.hand.cards)) return;
  const { game, hands, hand, player } = turn;
  const mine = hands.filter((h) => h.player_id === playerId);
  if (mine.length > (game.settings.max_splits || 0)) {
    throw new MoveError(`Max ${game.settings.max_splits} splits allowed`);
  }
  const bet = hand.bet_amount;
  const chips = tracksChips(game, player);
  if (chips && player.balance < bet) throw new MoveError("Not enough chips to split");

  const shoe = shoeOf(game);
  const inPlay = cardsInPlay(hands, game.dealer_hand);
  const draw1 = takeCard(shoe, inPlay, game.settings.num_decks);
  const draw2 = takeCard(shoe, [...inPlay, draw1], game.settings.num_decks);
  const first = [hand.cards[0], draw1];
  const second = [hand.cards[1], draw2];
  // 21 on a split hand is an ordinary 21, not a blackjack. It stands by itself.
  const statusOf = (cards: string[]) => (calculateHandValue(cards).value === 21 ? "stood" : "active");

  if (!(await moveGame(gameId, ["playing"], shoePatch(shoe), game.current_round_id))) return;
  // Add the second hand first, so the turn can't pass to the dealer without it.
  const newHand = await run(
    supabase
      .from("blackjack_hands")
      .insert([
        {
          round_id: game.current_round_id,
          player_id: playerId,
          hand_index: Math.max(...mine.map((h) => h.hand_index)) + 1,
          cards: second,
          bet_amount: bet,
          status: statusOf(second),
          is_active: false,
        },
      ])
      .select()
      .single()
  );
  if (!(await playHand(hand.id, { cards: first, status: statusOf(first), is_active: statusOf(first) === "active" }))) {
    await run(supabase.from("blackjack_hands").delete().eq("id", newHand.id));
    return;
  }
  const action = { game_id: gameId, round_id: game.current_round_id, player_id: playerId };
  await Promise.all([
    changePlayer(playerId, (p) => ({
      balance: chips ? p.balance - bet : p.balance,
      current_bet: p.current_bet + bet,
      times_split: p.times_split + 1,
    })),
    logActions([
      { ...action, hand_id: hand.id, action_type: "split", card: null, details: { new_hand_id: newHand.id } },
      { ...action, hand_id: hand.id, action_type: "card_dealt_player", card: draw1, details: null },
      { ...action, hand_id: newHand.id, action_type: "card_dealt_player", card: draw2, details: null },
    ]),
  ]);
  await advanceTurn(gameId);
}

export async function decideInsurance(gameId: string, playerId: string, take: boolean): Promise<void> {
  const { game, players, hands } = await loadTable(gameId);
  const hand = hands.find((h) => h.player_id === playerId && h.hand_index === 0);
  const player = players.find((p) => p.id === playerId);
  if (game.status !== "insurance" || !hand || !player || hand.insurance_bet > 0) return;
  const amount = Math.floor(hand.bet_amount / 2);
  const taking = take && amount > 0;
  if (taking) {
    const chips = tracksChips(game, player);
    if (chips && player.balance < amount) throw new MoveError("Not enough chips for insurance");
    await Promise.all([
      run(supabase.from("blackjack_hands").update({ insurance_bet: amount }).eq("id", hand.id)),
      changePlayer(playerId, (p) => ({
        balance: chips ? p.balance - amount : p.balance,
        times_insurance: p.times_insurance + 1,
      })),
    ]);
  }
  // Logged last: the round moves on once every player's decision is in the log.
  await logActions([
    {
      game_id: gameId, round_id: game.current_round_id, player_id: playerId, hand_id: hand.id,
      action_type: taking ? "insurance_taken" : "insurance_declined", amount: taking ? amount : null,
    },
  ]);
}
