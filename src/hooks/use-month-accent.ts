import { useLayoutEffect } from "react";
import { MONTHS, currentMonthIndex } from "@/lib/months";

/** The month's accent, set on <html> so dialogs portalled into <body> get it too. */
export function useMonthAccent() {
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("--accent-month", MONTHS[currentMonthIndex()].accent);
    return () => {
      style.removeProperty("--accent-month");
    };
  }, []);
}
