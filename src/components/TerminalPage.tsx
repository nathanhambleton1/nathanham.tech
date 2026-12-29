import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import AsciiWordmark from "@/components/AsciiWordmark";
import Mascot from "@/components/Mascot";
import MonthBackdrop from "@/components/MonthBackdrop";
import TerminalMenu, { type MenuItem } from "@/components/TerminalMenu";
import { MONTHS, currentMonthIndex } from "@/lib/months";

interface ScreenProps {
  /** The page's name, one entry per line of terminal art. */
  title: string[];
  children: ReactNode;
}

/** A wordmark and a dog to play with (src/mascot), drawn in terminal characters, above whatever the page is for. */
export const TerminalScreen = ({ title, children }: ScreenProps) => {
  const [month] = useState(() => MONTHS[currentMonthIndex()]);
  const yard = useRef<HTMLDivElement>(null);

  return (
    <main
      className="relative flex min-h-[100svh] select-none [&[data-dragging]_a]:pointer-events-none flex-col justify-center overflow-hidden bg-black px-5 py-10 font-mono text-[#f5f5f7] antialiased [font-variant-ligatures:none]"
      style={{ "--accent-month": month.accent } as CSSProperties}
    >
      <MonthBackdrop theme={month} />

      <div className="relative mx-auto w-full max-w-xl [container-type:inline-size]">
        {/* The dog's home: he walks along the line under it, drawn by Mascot. */}
        <div ref={yard} className="relative mb-10 pb-[52px] sm:pb-[64px]">
          <AsciiWordmark lines={title} />
        </div>

        {children}
      </div>

      <Mascot theme={month} yard={yard} />
    </main>
  );
};

interface Props {
  title: string[];
  menuLabel: string;
  items: MenuItem[];
}

const TerminalPage = ({ title, menuLabel, items }: Props) => (
  <TerminalScreen title={title}>
    <TerminalMenu label={menuLabel} items={items} />
  </TerminalScreen>
);

export default TerminalPage;
