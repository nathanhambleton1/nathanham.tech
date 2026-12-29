import { cn } from "@/lib/utils";
import { calculateHandValue } from "../../lib/blackjackRules";
import PlayingCard from "./PlayingCard";

interface CardHandProps {
  cards: string[];
  /** Write the total underneath. */
  showTotal?: boolean;
  /** Sets the size of the cards through its font size. */
  className?: string;
}

const CardHand = ({ cards, showTotal, className }: CardHandProps) => {
  const { value, soft } = calculateHandValue(cards);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className={cn("flex justify-center text-base", className)}>
        {cards.length === 0 ? (
          <div className="h-[7em] w-[5em] border-2 border-dashed border-white/20" />
        ) : (
          cards.map((card, i) => (
            // Overlapped enough to keep each card's rank and suit in view.
            <PlayingCard key={`${i}-${card}`} card={card} className={i > 0 ? (cards.length > 4 ? "-ml-[3.1em]" : "-ml-[2.6em]") : ""} />
          ))
        )}
      </div>
      {showTotal && cards.length > 0 && (
        <p className={cn("text-sm font-bold", value > 21 && "text-[#ff5f56]")}>
          {value > 21 ? `Bust (${value})` : value === 21 && cards.length === 2 ? "21 in two" : `${value}${soft ? " soft" : ""}`}
        </p>
      )}
    </div>
  );
};

export default CardHand;
