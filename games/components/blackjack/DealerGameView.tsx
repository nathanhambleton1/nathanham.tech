import { cn } from "@/lib/utils";
import { orderPlayers } from "../../lib/blackjackRules";
import {
  formatBet, formatNet, formatStanding, handNet, usesChips,
  type BlackjackGame, type BlackjackHand, type BlackjackPlayer, type ChipRequest,
} from "../../lib/blackjackTypes";
import { CharBar, Section, TermButton } from "../terminal";
import CardHand from "./CardHand";
import ChipRequests from "./ChipRequests";

interface Props {
  game: BlackjackGame;
  players: BlackjackPlayer[];
  hands: BlackjackHand[];
  chipRequests: ChipRequest[];
  onAnswerChipRequest: (requestId: string, approve: boolean) => void;
  onReshuffle: () => void;
}

const DealerGameView = ({ game, players, hands, chipRequests, onAnswerChipRequest, onReshuffle }: Props) => {
  const chipsEnabled = game.settings.chips_enabled ?? true;
  const seats = orderPlayers(game.turn_order, players.filter((p) => !p.is_dealer));
  const total = game.settings.num_decks * 52;
  const left = game.remaining_cards?.length ?? 0;

  // The house wins what the players lose, insurance included.
  const houseNet = hands.reduce((sum, hand) => {
    const p = players.find((x) => x.id === hand.player_id);
    if (!hand.result || !p || !usesChips(p, chipsEnabled)) return sum;
    // A round that was called off returns the insurance too.
    const decided = ["blackjack", "stood", "busted"].includes(game.dealer_status);
    const insurance = !decided ? 0 : game.dealer_status === "blackjack" ? -2 * hand.insurance_bet : hand.insurance_bet;
    return sum - handNet(hand) + insurance;
  }, 0);

  return (
    <div>
      {chipsEnabled && <ChipRequests requests={chipRequests} players={players} onAnswer={onAnswerChipRequest} />}

      <div className="mb-10">
        <p className="mb-2 text-center text-sm text-white/60">Your hand</p>
        <CardHand cards={game.dealer_hand || []} showTotal className="text-lg sm:text-xl" />
        {hands.some((h) => h.result) && chipsEnabled && (
          <p className="mt-2 text-center text-sm">
            House this round{" "}
            <b className={houseNet < 0 ? "text-[#ff5f56]" : "text-[var(--accent-month)]"}>
              {houseNet > 0 ? "+" : houseNet < 0 ? "-" : ""}${Math.abs(houseNet)}
            </b>
          </p>
        )}
      </div>

      <Section title="Players" detail={seats.length}>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {seats.map((p) => {
            const mine = hands.filter((h) => h.player_id === p.id);
            const turn = mine.some((h) => h.is_active && h.status === "active");
            return (
              <li key={p.id} className={cn("border bg-black/80 p-3", turn ? "border-[var(--accent-month)]" : "border-white/20")}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate font-bold">
                    {turn && <span className="text-[var(--accent-month)]">{"> "}</span>}
                    {p.name}
                    {!p.is_online && <span className="font-normal text-white/40"> left</span>}
                  </p>
                  <p className="shrink-0 text-sm text-white/60">{formatStanding(p, chipsEnabled)}</p>
                </div>
                {mine.length === 0 && (
                  <p className="mt-2 text-sm text-white/60">
                    {game.status === "betting"
                      ? p.has_placed_bet ? `Bet ${formatBet(p.current_bet, p, chipsEnabled)}` : "Choosing a bet..."
                      : "Not in this round"}
                  </p>
                )}
                <div className="flex flex-wrap justify-center gap-4">
                  {mine.map((hand) => (
                    <div key={hand.id} className="mt-3">
                      <CardHand cards={hand.cards} showTotal className="text-sm" />
                      <p className="mt-1 text-center text-sm text-white/60">
                        {hand.result
                          ? <b className="text-[#f5f5f7]">{formatNet(handNet(hand), p, chipsEnabled)}</b>
                          : `Bet ${formatBet(hand.bet_amount, p, chipsEnabled)}`}
                      </p>
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Shoe" detail={`${left} of ${total}`}>
        <CharBar percent={total > 0 ? (left / total) * 100 : 0} />
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm text-white/60">{left < total * 0.25 ? "Reshuffles before the next round." : "Reshuffles by itself below 25%."}</p>
          <TermButton onClick={onReshuffle}>Reshuffle</TermButton>
        </div>
      </Section>
    </div>
  );
};

export default DealerGameView;
