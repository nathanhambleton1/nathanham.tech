// The finance chrome. Finance is mounted inside SiteLayout, so the site's own
// header and footer carry straight through from the home page; this only adds
// what the home page has around its content (faded grid + grain backdrop, the
// "// label" eyebrow row) and a pill sub-nav for the nine finance pages.

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtLongDay, todayISO } from "../lib/dates";
import { APP_VERSION } from "../lib/version";

interface NavItem {
  label: string;
  to: string;
  end?: boolean;
}

const NAV: NavItem[] = [
  { label: "Money Flow", to: "", end: true },
  { label: "Bills", to: "bills" },
  { label: "Savings", to: "savings" },
  { label: "Paychecks", to: "paychecks" },
  { label: "PTO", to: "pto" },
  { label: "Accounts", to: "accounts" },
  { label: "Taxes", to: "taxes" },
  { label: "Reports", to: "reports" },
  { label: "Settings", to: "settings", end: true },
];

const BASE = "/finance";

const href = (to: string) => (to ? `${BASE}/${to}` : BASE);

const pillClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "snap-start whitespace-nowrap rounded-full px-3.5 py-2 text-sm sm:py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
    isActive
      ? "bg-foreground/10 text-foreground shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.08)]"
      : "text-muted-foreground hover:text-foreground",
  );

const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export interface ShellProps {
  /** Used for the document title. */
  title: string;
  children: ReactNode;
  /** Rendered by pages that need a banner above their content. */
  message?: string | null;
  error?: string | null;
}

/**
 * Copy each table's column headings onto its cells as data-label.
 *
 * On a phone the tables collapse into one card per row (see finance.css), and
 * each value needs its heading beside it. Doing it here, once, means no page
 * has to repeat its headings in every cell, and a table added later gets the
 * phone layout for free. The observer keeps labels current as rows re-render.
 */
function useTableLabels(root: React.RefObject<HTMLElement>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const label = () => {
      el.querySelectorAll("table").forEach((table) => {
        const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent?.trim() ?? "");
        table.querySelectorAll("tbody tr").forEach((row) => {
          [...row.children].forEach((cell, index) => {
            const text = heads[index] ?? "";
            if (cell.getAttribute("data-label") !== text) cell.setAttribute("data-label", text);
          });
        });
      });
    };
    label();
    const observer = new MutationObserver(label);
    observer.observe(el, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [root]);
}

export default function Shell({ title, children, message, error }: ShellProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = `${title} · Finance`;
  }, [title]);

  useTableLabels(contentRef);

  // The page nav scrolls sideways on a phone; keep the current page in view.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>("[aria-current=page]");
    active?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <div className="shell relative isolate overflow-hidden">
      {/* Ambient background: fading grid, film grain (same as the home page). */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[linear-gradient(hsl(var(--foreground)/0.05)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--foreground)/0.05)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_40%_at_50%_0%,black,transparent)]" />
        <div className="absolute inset-0 opacity-[0.035] mix-blend-overlay" style={{ backgroundImage: NOISE }} />
      </div>

      <div className="content" ref={contentRef}>
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:mb-6 sm:gap-3 sm:text-xs sm:tracking-[0.2em]">
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand shadow-[0_0_10px_hsl(var(--brand))]" />
            Finance · {fmtLongDay(todayISO())}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-foreground/[0.03] px-3 py-1 normal-case tracking-normal">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" />
            Private · v{APP_VERSION}
          </span>
        </div>

        <nav
          ref={navRef}
          aria-label="Finance"
          className="finance-nav no-print mb-6 flex snap-x gap-1 overflow-x-auto rounded-2xl border border-foreground/10 bg-foreground/[0.03] p-1.5 shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] [scrollbar-width:none] sm:mb-10 [&::-webkit-scrollbar]:hidden"
        >
          {NAV.map((item) => (
            <NavLink key={item.to} to={href(item.to)} end={item.end} className={pillClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        {message && <div className="alert">{message}</div>}
        {error && <div className="alert error">{error}</div>}
        {children}
      </div>
    </div>
  );
}
