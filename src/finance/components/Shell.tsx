// The finance chrome, in the terminal look of the home page and the games: the
// month's weather behind everything, a way back home, and a strip of links to
// the nine finance pages.

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import MonthBackdrop from "@/components/MonthBackdrop";
import { MONTHS, currentMonthIndex } from "@/lib/months";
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

export interface ShellProps {
  /** Names the page for screen readers. The browser tab always says nathanham.tech. */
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
  const [month] = useState(() => MONTHS[currentMonthIndex()]);

  useTableLabels(contentRef);

  // The page nav scrolls sideways on a phone; keep the current page in view.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>("[aria-current=page]");
    active?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <main className="shell" aria-label={title}>
      {/* Pinned to the screen, and dimmer than on the menus so it never competes with the numbers. */}
      <div aria-hidden className="shell-backdrop no-print">
        <MonthBackdrop theme={month} />
      </div>

      <div className="content" ref={contentRef}>
        <div className="shell-top no-print">
          <Link to="/" className="home-link">
            <span aria-hidden>{"< "}</span>Home
          </Link>
          <span className="date-line">
            {fmtLongDay(todayISO())} · v{APP_VERSION}
          </span>
        </div>

        <nav ref={navRef} aria-label="Finance" className="finance-nav no-print">
          {NAV.map((item) => (
            <NavLink key={item.to} to={href(item.to)} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        {message && <div className="alert">{message}</div>}
        {error && <div className="alert error">{error}</div>}
        {children}
      </div>
    </main>
  );
}
