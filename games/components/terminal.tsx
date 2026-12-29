import { useId, useState, type ButtonHTMLAttributes, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import MonthBackdrop from "@/components/MonthBackdrop";
import { drawGrid, drawPixels, fitColumns } from "@/lib/asciiFont";
import { MONTHS, currentMonthIndex } from "@/lib/months";
import { cn } from "@/lib/utils";

// The terminal look of the menus (src/components/TerminalPage.tsx) for pages
// that are used rather than just clicked through.

const FOCUS = "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-month)]";

const PIXEL = 3;

/** The page's name on one line in the wordmark's letters, drawn solid because # is unreadable this small. */
const PixelTitle = ({ text }: { text: string }) => {
  const rows = drawPixels(text.toLowerCase().replace(/[^a-z ]/g, ""));
  const width = rows[0].length;
  const path = rows
    .flatMap((row, y) => [...row.matchAll(/#+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`))
    .join("");
  return (
    <h1 aria-label={text}>
      <svg
        aria-hidden
        viewBox={`0 0 ${width} ${rows.length}`}
        width={width * PIXEL}
        height={rows.length * PIXEL}
        shapeRendering="crispEdges"
        fill="currentColor"
        className="h-auto max-w-full"
      >
        <path d={path} />
      </svg>
    </h1>
  );
};

interface GamePageProps {
  title: string;
  intro: ReactNode;
  wide?: boolean;
  children: ReactNode;
}

export const GamePage = ({ title, intro, wide, children }: GamePageProps) => {
  const [month] = useState(() => MONTHS[currentMonthIndex()]);

  return (
    <main
      className="terminal-game relative min-h-[100svh] bg-black px-5 pb-16 pt-6 font-mono text-[#f5f5f7] antialiased [font-variant-ligatures:none]"
      style={{ "--accent-month": month.accent } as CSSProperties}
    >
      {/* Pinned to the screen, and dimmer than on the menus so it never competes with the game. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 opacity-50">
        <MonthBackdrop theme={month} />
      </div>

      {/* No transform, filter or container-type here: they would offset dragged items. */}
      <div className={cn("relative mx-auto w-full", wide ? "max-w-5xl" : "max-w-xl")}>
        <Link
          to="/games"
          className={cn("inline-flex min-h-11 items-center gap-[1ch] font-bold text-white/60 hover:text-[var(--accent-month)]", FOCUS)}
        >
          <span aria-hidden>{"<"}</span>Games
        </Link>
        <header className="mb-8 mt-3">
          <PixelTitle text={title} />
          <p className="mt-4 text-sm text-white/60">{intro}</p>
        </header>
        {children}
      </div>
    </main>
  );
};

/** Text in the wordmark's pixel font, as wide as its parent. */
export const AsciiArt = ({ lines, className }: { lines: string[]; className?: string }) => {
  const grid = drawGrid(lines);
  return (
    <div aria-hidden className={cn("w-full [container-type:inline-size]", className)}>
      <pre className="w-max select-none font-mono font-bold leading-[1.08]" style={{ fontSize: fitColumns(grid[0].length) }}>
        {grid.join("\n")}
      </pre>
    </div>
  );
};

/** A titled block, its heading set like a row of the menu. */
export const Section = ({ title, detail, children }: { title: string; detail?: ReactNode; children: ReactNode }) => (
  <section className="mb-12">
    <h2 className="mb-5 flex items-center gap-[1ch] text-lg font-bold">
      <span aria-hidden className="text-[var(--accent-month)]">{">"}</span>
      {title}
      <span aria-hidden className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-right font-normal text-white/25">
        {".".repeat(120)}
      </span>
      {detail !== undefined && <span className="text-sm font-normal text-white/60">[{detail}]</span>}
    </h2>
    {children}
  </section>
);

export const Box = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn("border border-white/20 bg-black/80 p-4", className)}>{children}</div>
);

export const Notice = ({ className, children }: { className?: string; children: ReactNode }) => (
  <p className={cn("flex gap-[1ch] text-sm text-white/80", className)}>
    <span aria-hidden className="font-bold text-[var(--accent-month)]">!</span>
    <span>{children}</span>
  </p>
);

interface TermButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  primary?: boolean;
}

export const TermButton = ({ primary, className, type = "button", ...props }: TermButtonProps) => (
  <button
    type={type}
    className={cn(
      "inline-flex min-h-11 items-center justify-center border px-4 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
      primary
        ? "border-[var(--accent-month)] bg-[var(--accent-month)] text-black enabled:hover:bg-black enabled:hover:text-[var(--accent-month)]"
        : "border-white/25 bg-black/80 text-white/80 enabled:hover:border-[var(--accent-month)] enabled:hover:text-[var(--accent-month)]",
      FOCUS,
      className,
    )}
    {...props}
  />
);

/** Small text-only action, such as removing a name or resetting a match. */
export const TextButton = ({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type={type}
    className={cn("min-h-9 text-sm text-white/60 hover:text-[var(--accent-month)] disabled:opacity-40", FOCUS, className)}
    {...props}
  />
);

export interface Option<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

interface PickProps<T extends string | number> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: NoInfer<T>) => void;
  disabled?: boolean;
}

/** One choice out of a few short ones, side by side. */
export const Segments = <T extends string | number>({ label, options, value, onChange, disabled }: PickProps<T>) => (
  <div role="group" aria-label={label} className="flex border border-white/25 bg-black/80">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        disabled={disabled}
        onClick={() => onChange(option.value)}
        className={cn(
          "min-h-11 min-w-0 flex-1 border-l border-white/25 px-2 py-2 text-sm font-bold transition-colors first:border-l-0 disabled:cursor-not-allowed",
          option.value === value ? "bg-[var(--accent-month)] text-black" : "text-white/60 enabled:hover:text-[var(--accent-month)] disabled:opacity-40",
          FOCUS,
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);

interface MarkProps {
  type: "radio" | "checkbox";
  name?: string;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** A real radio or checkbox, drawn as (*) or [x]. */
const Mark = ({ type, name, label, hint, checked, disabled, onChange }: MarkProps) => {
  const [open, close] = type === "radio" ? ["(", ")"] : ["[", "]"];
  return (
    <label
      className={cn(
        "relative flex min-h-9 gap-[1ch] py-1.5 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent-month)]",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:text-[var(--accent-month)]",
      )}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      <span aria-hidden className={cn("whitespace-pre font-bold", checked ? "text-[var(--accent-month)]" : "text-white/50")}>
        {open}
        {checked ? (type === "radio" ? "*" : "x") : " "}
        {close}
      </span>
      <span>
        <span className={cn(checked && "font-bold")}>{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-white/60">{hint}</span>}
      </span>
    </label>
  );
};

export const Checkbox = (props: Omit<MarkProps, "type" | "name">) => <Mark type="checkbox" {...props} />;

/** One choice out of a few that need a sentence each. */
export const Choices = <T extends string>({ label, options, value, onChange, disabled }: PickProps<T>) => {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-white/60">{label}</legend>
      {options.map((option) => (
        <Mark
          key={option.value}
          type="radio"
          name={name}
          label={option.label}
          hint={option.hint}
          checked={option.value === value}
          disabled={disabled}
          onChange={() => onChange(option.value)}
        />
      ))}
    </fieldset>
  );
};

interface PromptProps {
  label: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

/** A command line that adds what is typed into it. */
export const Prompt = ({ label, value, maxLength, onChange, onSubmit }: PromptProps) => {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form onSubmit={submit} className="flex gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-[1ch] border border-white/25 bg-black/80 px-3 focus-within:border-[var(--accent-month)]">
        <span aria-hidden className="font-bold text-[var(--accent-month)]">$</span>
        <input
          aria-label={label}
          placeholder={label}
          value={value}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          enterKeyHint="done"
          className="h-11 w-full min-w-0 bg-transparent text-base caret-[var(--accent-month)] outline-none placeholder:text-white/40"
        />
      </label>
      <TermButton type="submit" primary>
        Add
      </TermButton>
    </form>
  );
};

/** A name in a list, with a button to take it out. */
export const Tag = ({ name, onRemove }: { name: string; onRemove: () => void }) => (
  <li className="flex items-center border border-white/25 bg-black/80 pl-3 text-sm">
    {name}
    <TextButton aria-label={`Remove ${name}`} onClick={onRemove} className="min-w-9 font-bold">
      x
    </TextButton>
  </li>
);

/** [#####.....], filling whatever width it is given. */
export const CharBar = ({ percent }: { percent: number }) => (
  <div aria-hidden className="flex select-none font-bold leading-none">
    <span className="text-white/50">[</span>
    <div className="relative min-w-0 flex-1 overflow-hidden whitespace-nowrap text-white/25">
      {".".repeat(200)}
      <div
        className="absolute inset-y-0 left-0 overflow-hidden bg-black text-[var(--accent-month)] transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
        style={{ width: `${percent}%` }}
      >
        {"#".repeat(200)}
      </div>
    </div>
    <span className="text-white/50">]</span>
  </div>
);
