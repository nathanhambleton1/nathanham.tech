import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ScrambleText from "@/components/ScrambleText";
import { cn } from "@/lib/utils";

export interface MenuItem {
  path: string;
  name: string;
  /** A page outside this React app, such as the ones in public/. */
  standalone?: boolean;
}

interface Props {
  label: string;
  items: MenuItem[];
}

/** Links as terminal prompts. The mouse or the arrow keys pick one; Enter or its number opens it. */
const TerminalMenu = ({ label, items }: Props) => {
  const [selected, setSelected] = useState<number | null>(null);
  const navigate = useNavigate();
  const links = useRef<(HTMLAnchorElement | null)[]>([]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const numbered = items[Number(event.key) - 1];
      if (numbered) return numbered.standalone ? window.location.assign(numbered.path) : navigate(numbered.path);
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const from = selected ?? (step > 0 ? -1 : 0);
      const next = (from + step + items.length) % items.length;
      setSelected(next);
      links.current[next]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, navigate, items]);

  const row = ({ path, name, standalone }: MenuItem, i: number) => (
    <li key={path}>
      <Link
        ref={(el) => (links.current[i] = el)}
        to={path}
        reloadDocument={standalone}
        onPointerEnter={(event) => event.pointerType === "mouse" && setSelected(i)}
        onPointerLeave={() => setSelected(null)}
        onFocus={() => setSelected(i)}
        onBlur={() => setSelected(null)}
        className="flex w-fit min-h-12 items-center gap-[1ch] pr-6 text-xl sm:w-full sm:pr-0 font-bold outline-none active:text-[var(--accent-month)]"
      >
        <span aria-hidden className={i === selected ? "text-[var(--accent-month)]" : "text-white/40"}>
          {">"}
        </span>
        <span className="shrink-0">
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
  );

  return (
    <nav aria-label={label}>
      <ul>
        {items.map(row)}
      </ul>
    </nav>
  );
};

export default TerminalMenu;
