import { cn } from "@/lib/utils";
import { formatBet, formatNet, handNet, type BlackjackGame, type BlackjackHand, type BlackjackPlayer } from "../../lib/blackjackTypes";
import CardHand from "./CardHand";

interface Props {
  game: BlackjackGame;
  player: BlackjackPlayer;
  hands: BlackjackHand[];
}

const RESULTS: Record<string, string> = { win: "Win", loss: "Loss", push: "Push", blackjack: "Blackjack!" };

const PlayerGameView = ({ game, player, hands }: Props) => {
  const chipsEnabled = game.settings.chips_enabled ?? true;
  const left = game.remaining_cards?.length ?? 0;
  const total = game.settings.num_decks * 52;

  /** Lost once play goes on, because the dealer has checked for blackjack by then. */
  const insuranceText = (hand: BlackjackHand) => {
    const bet = formatBet(hand.insurance_bet, player, chipsEnabled);
    if (!hand.result && game.status !== "playing") return `Insured for ${bet}`;
    if (game.dealer_status === "blackjack") return `Insurance ${formatNet(hand.insurance_bet * 2, player, chipsEnabled)}`;
    return hand.result === "push" && game.dealer_status === "waiting"
      ? "Insurance returned"
      : `Insurance ${formatNet(-hand.insurance_bet, player, chipsEnabled)}`;
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-evenly gap-6">
      <div>
        <p className="mb-2 text-center text-sm text-white/60">Dealer</p>
        <CardHand cards={game.dealer_hand || []} className="text-xl" />
      </div>

      <div className="flex flex-wrap items-start justify-center gap-4">
        {hands.length === 0 && (
          <div>
            <p className="mb-2 text-center text-sm text-white/60">Your hand</p>
            <CardHand cards={[]} className="text-xl" />
          </div>
        )}
        {hands.map((hand) => {
          const turn = game.status === "playing" && hand.is_active && hand.status === "active";
          return (
            <div key={hand.id} className={cn("border bg-black/80 p-3 transition-colors", turn ? "border-[var(--accent-month)]" : "border-white/20")}>
              <p className={cn("mb-2 text-center text-sm", turn ? "font-bold text-[var(--accent-month)]" : "text-white/60")}>
                {hands.length > 1 ? `Hand ${hand.hand_index + 1}` : "Your hand"} · {formatBet(hand.bet_amount, player, chipsEnabled)}
              </p>
              <CardHand cards={hand.cards} className={hands.length > 1 ? "text-sm sm:text-xl" : "text-xl"} />
              {!hand.result && hand.status === "busted" && <p className="mt-2 text-center font-bold text-[#ff5f56]">Bust</p>}
              {hand.insurance_bet > 0 && <p className="mt-2 text-center text-sm text-white/80">{insuranceText(hand)}</p>}
              {hand.result && (
                <p
                  className={cn(
                    "mt-2 text-center text-lg font-bold",
                    hand.result === "loss" ? "text-[#ff5f56]" : hand.result !== "push" && "text-[var(--accent-month)]"
                  )}
                >
                  {RESULTS[hand.result]} {formatNet(handNet(hand), player, chipsEnabled)}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-white/40">Shoe: {left} of {total} cards</p>
    </div>
  );
};

export default PlayerGameView;
