import type { InputHTMLAttributes } from "react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** A command line without its own button. */
export const TermInput = ({ label, value, onChange, ...props }: Props) => (
  <label className="flex items-center gap-[1ch] border border-white/25 bg-black/80 px-3 focus-within:border-[var(--accent-month)]">
    <span aria-hidden className="font-bold text-[var(--accent-month)]">$</span>
    <input
      {...props}
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      autoComplete="off"
      className="h-12 w-full min-w-0 bg-transparent text-base caret-[var(--accent-month)] outline-none placeholder:text-white/40"
    />
  </label>
);
