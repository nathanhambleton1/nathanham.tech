import { useState } from "react";
import { toast } from "sonner";
import ScrambleText from "@/components/ScrambleText";
import { cn } from "@/lib/utils";
import { AsciiArt, GamePage, Section, TermButton } from "../components/terminal";

const SUITS = ["♠", "♥", "♦", "♣"] as const;
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
type Suit = (typeof SUITS)[number];
type Rank = (typeof RANKS)[number];

interface CardType {
  rank: Rank;
  suit: Suit;
}

const SUIT_NAMES: Record<Suit, string> = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };

const RULES: Record<Rank, { name: string; text: string }> = {
  A: { name: "Waterfall", text: "Everyone drinks, can't stop until the person to your right stops" },
  "2": { name: "You", text: "Choose someone to drink" },
  "3": { name: "Me", text: "You drink" },
  "4": { name: "Floor", text: "Last person to touch the floor drinks" },
  "5": { name: "Guys", text: "All guys drink" },
  "6": { name: "Chicks", text: "All girls drink" },
  "7": { name: "Heaven", text: "Last person to raise their hand drinks" },
  "8": { name: "Mate", text: "Choose a drinking buddy" },
  "9": { name: "Rhyme", text: "Pick a word, everyone rhymes or drinks" },
  "10": { name: "Categories", text: "Pick a category, everyone names something or drinks" },
  J: { name: "Never Have I Ever", text: "Three fingers up, drink for each you've done" },
  Q: { name: "Question Master", text: "People must answer your questions with questions" },
  K: { name: "King's Cup", text: "Pour some of your drink into the King's Cup. Last King drinks it all!" },
};

const suitColor = (suit: Suit) => (suit === "♥" || suit === "♦" ? "text-[#ff5f56]" : "text-[#f5f5f7]");

const shuffledDeck = () => {
  const deck: CardType[] = SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
};

const KingsCup = () => {
  const [deck, setDeck] = useState<CardType[]>([]);
  const [history, setHistory] = useState<CardType[]>([]);
  const [isInitialized, setIsInitialized] = useState(false);
  const current = history[0];

  const shuffle = () => {
    setDeck(shuffledDeck());
    setHistory([]);
    setIsInitialized(true);
    toast.success("Deck shuffled and ready");
  };

  const drawCard = () => {
    const [drawn, ...rest] = deck;
    setDeck(rest);
    setHistory([drawn, ...history].slice(0, 5));
  };

  return (
    <GamePage title="King's Cup" intro="A deck of cards with the rules built in.">
      <div className="mb-10 flex flex-col items-center gap-6 sm:flex-row sm:items-stretch">
        <div
          aria-hidden
          className={cn(
            "flex aspect-[5/7] w-48 shrink-0 flex-col items-center justify-center gap-5 overflow-hidden border-2 bg-black/80",
            current ? cn("border-white/60", suitColor(current.suit)) : "border-white/25",
          )}
        >
          {current ? (
            <>
              <AsciiArt lines={[current.rank]} className={current.rank === "10" ? "w-28" : "w-[4.5rem]"} />
              <AsciiArt lines={[current.suit]} className="w-20" />
            </>
          ) : (
            <pre className="select-none font-mono text-sm leading-tight text-white/25">
              {Array.from({ length: 18 }, (_, y) => (y % 2 ? ": " : " :").repeat(14)).join("\n")}
            </pre>
          )}
        </div>

        <div aria-live="polite" className="flex w-full min-w-0 flex-1 flex-col justify-center sm:min-h-0 min-h-32 text-center sm:text-left">
          {current ? (
            <>
              <p className="sr-only">{`${current.rank} of ${SUIT_NAMES[current.suit]}`}</p>
              <p className="text-2xl font-bold text-[var(--accent-month)]">
                <ScrambleText key={deck.length} text={RULES[current.rank].name} active />
              </p>
              <p className="mt-3 leading-relaxed text-white/80">{RULES[current.rank].text}</p>
            </>
          ) : (
            <p className="text-white/60">{isInitialized ? "Draw a card to begin." : "Shuffle the deck to start."}</p>
          )}
        </div>
      </div>

      <div className="mb-3 flex gap-3">
        {deck.length > 0 ? (
          <>
            <TermButton primary onClick={drawCard} className="min-h-14 flex-1 text-lg">
              Draw card
            </TermButton>
            <TermButton onClick={shuffle} className="min-h-14">
              Reshuffle
            </TermButton>
          </>
        ) : (
          <TermButton primary onClick={shuffle} className="min-h-14 flex-1 text-lg">
            {isInitialized ? "Reshuffle" : "Shuffle and start"}
          </TermButton>
        )}
      </div>
      {isInitialized && <p className="mb-12 text-sm text-white/60">{deck.length} of 52 cards left</p>}

      {history.length > 0 && (
        <Section title="Recent cards">
          <ul>
            {history.map((card) => (
              <li key={card.rank + card.suit} className="flex min-h-10 items-center gap-[1ch]">
                <span className={cn("w-[4ch] text-xl font-bold", suitColor(card.suit))}>
                  {card.rank}
                  {card.suit}
                </span>
                <span className="text-sm text-white/80">{RULES[card.rank].name}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </GamePage>
  );
};

export default KingsCup;
