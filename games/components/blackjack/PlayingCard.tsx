import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { HIDDEN_CARD } from "../../lib/blackjackRules";

const SUITS: Record<string, { symbol: string; name: string }> = {
  S: { symbol: "♠", name: "spades" },
  H: { symbol: "♥", name: "hearts" },
  D: { symbol: "♦", name: "diamonds" },
  C: { symbol: "♣", name: "clubs" },
};

/** Sized in em, so the hand sets the card size with its font size. */
const PlayingCard = ({ card, className }: { card: string; className?: string }) => {
  const hidden = card === HIDDEN_CARD;
  const suit = SUITS[card.slice(-1)];
  const rank = card.slice(0, -1);
  const red = card.endsWith("H") || card.endsWith("D");

  return (
    <motion.div
      initial={{ opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      role="img"
      aria-label={hidden ? "Face-down card" : `${rank} of ${suit?.name}`}
      className={cn(
        "relative h-[7em] w-[5em] shrink-0 select-none overflow-hidden border-2 bg-black font-mono",
        hidden ? "border-white/40" : "border-white/70",
        red ? "text-[#ff5f56]" : "text-[#f5f5f7]",
        className
      )}
    >
      {hidden ? (
        <pre aria-hidden className="text-[0.8em] leading-tight text-white/30">
          {Array.from({ length: 10 }, (_, y) => (y % 2 ? " # " : "# #").repeat(5)).join("\n")}
        </pre>
      ) : (
        <div aria-hidden>
          <div className="absolute left-[0.3em] top-[0.2em] text-[1.3em] font-bold leading-none">{rank}</div>
          <div className="absolute left-[0.35em] top-[1.55em] text-[1.1em] leading-none">{suit?.symbol}</div>
          <div className="absolute bottom-[0.1em] right-[0.15em] text-[2.8em] leading-none">{suit?.symbol}</div>
        </div>
      )}
    </motion.div>
  );
};

export default PlayingCard;
