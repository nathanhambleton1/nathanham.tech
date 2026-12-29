import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import AsciiWordmark from "@/components/AsciiWordmark";
import Mascot from "@/components/Mascot";
import MonthBackdrop from "@/components/MonthBackdrop";
import ScrambleText from "@/components/ScrambleText";
import { MONTHS, currentMonthIndex } from "@/lib/months";
import { DEFAULT_TITLE, SITES } from "@/lib/sites";
import { cn } from "@/lib/utils";

// Landing page at "/": the wordmark, a dog to play with (src/mascot)
// and a menu of the main sites in src/lib/sites.ts, all drawn in terminal characters.

const OPTIONS = SITES.filter((site) => site.group === "main");

/** The sites as terminal prompts. The mouse or the arrow keys pick one; Enter or its number opens it. */
const Menu = () => {
  const [selected, setSelected] = useState<number | null>(null);
  const navigate = useNavigate();
  const links = useRef<(HTMLAnchorElement | null)[]>([]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const numbered = OPTIONS[Number(event.key) - 1];
      if (numbered) return navigate(numbered.path);
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const from = selected ?? (step > 0 ? -1 : 0);
      const next = (from + step + OPTIONS.length) % OPTIONS.length;
      setSelected(next);
      links.current[next]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, navigate]);

  return (
    <nav aria-label="Sites">
      <ul>
        {OPTIONS.map(({ path, name }, i) => (
          <li key={path}>
            <Link
              ref={(el) => (links.current[i] = el)}
              to={path}
              onPointerEnter={(event) => event.pointerType === "mouse" && setSelected(i)}
              onPointerLeave={() => setSelected(null)}
              onFocus={() => setSelected(i)}
              onBlur={() => setSelected(null)}
              className="flex w-fit min-h-12 items-center gap-[1ch] pr-6 text-xl sm:w-full sm:pr-0 font-bold outline-none active:text-[var(--accent-month)]"
            >
              <span aria-hidden className={i === selected ? "text-[var(--accent-month)]" : "text-white/40"}>
                {">"}
              </span>
              <span>
                <ScrambleText text={name} active={i === selected} />
                {i === selected && (
                  <span aria-hidden className="text-[var(--accent-month)] motion-safe:animate-caret">
                    _
                  </span>
                )}
              </span>
              <span aria-hidden className="hidden min-w-0 flex-1 overflow-hidden whitespace-nowrap text-right font-normal text-white/25 sm:block">
                {".".repeat(60)}
              </span>
              <span aria-hidden className={cn("hidden font-normal sm:block", i === selected ? "text-[var(--accent-month)]" : "text-white/50")}>
                [{i + 1}]
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};

const Home = () => {
  const [month] = useState(() => MONTHS[currentMonthIndex()]);
  const yard = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = DEFAULT_TITLE;
  }, []);

  return (
    <main
      className="relative flex min-h-[100svh] select-none [&[data-dragging]_a]:pointer-events-none flex-col justify-center overflow-hidden bg-black px-5 py-10 font-mono text-[#f5f5f7] antialiased [font-variant-ligatures:none]"
      style={{ "--accent-month": month.accent } as CSSProperties}
    >
      <MonthBackdrop theme={month} />

      <div className="relative mx-auto w-full max-w-xl [container-type:inline-size]">
        {/* The dog's home: he walks along the line under it, drawn by Mascot. */}
        <div ref={yard} className="relative mb-10 pb-[52px] sm:pb-[64px]">
          <AsciiWordmark />
        </div>

        <Menu />
      </div>

      <Mascot theme={month} yard={yard} />
    </main>
  );
};

export default Home;
