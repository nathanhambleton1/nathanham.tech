import { useState, type CSSProperties, type ReactNode } from "react";
import MonthBackdrop from "@/components/MonthBackdrop";
import { MONTHS, currentMonthIndex } from "@/lib/months";
import { formatStanding, type BlackjackPlayer } from "../../lib/blackjackTypes";
import { TermButton } from "../terminal";

interface Props {
  code: string;
  player: BlackjackPlayer;
  chipsEnabled: boolean;
  onOpenMenu: () => void;
  /** Buttons kept in reach at the bottom of the screen. */
  actions: ReactNode;
  children: ReactNode;
}

/** The screen around the lobby and the table: who you are on top, what you can do at the bottom. */
const TableShell = ({ code, player, chipsEnabled, onOpenMenu, actions, children }: Props) => {
  const [month] = useState(() => MONTHS[currentMonthIndex()]);
  return (
    <main
      className="relative flex h-[100dvh] flex-col bg-black font-mono text-[#f5f5f7] antialiased [font-variant-ligatures:none]"
      style={{ "--accent-month": month.accent } as CSSProperties}
    >
      <div aria-hidden className="pointer-events-none fixed inset-0 opacity-40">
        <MonthBackdrop theme={month} />
      </div>
      <header className="relative shrink-0 border-b border-white/20 bg-black/80 px-5 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <p className="min-w-0 truncate font-bold">
            {player.name}{" "}
            <span className="font-normal text-[var(--accent-month)]">
              {player.is_dealer ? "dealer" : formatStanding(player, chipsEnabled)}
            </span>
          </p>
          <TermButton onClick={onOpenMenu} aria-label={`Table ${code}: invite, settings and leave`}>
            {code} [=]
          </TermButton>
        </div>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-6">
        <div className="mx-auto flex min-h-full max-w-5xl flex-col">{children}</div>
      </div>
      <footer className="relative shrink-0 border-t border-white/20 bg-black/90 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
        <div className="mx-auto max-w-xl">{actions}</div>
      </footer>
    </main>
  );
};

export default TableShell;
