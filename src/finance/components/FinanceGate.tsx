// The lock on /finance.
//
// A single password field, because sign-in only ever targets one account. What
// it submits is a real Supabase Auth sign-in, so this is not a screen you can
// skip past with devtools: without a session, every fin_* table returns zero
// rows to the anon key.

import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { TerminalScreen } from "@/components/TerminalPage";
import { useFinanceAuth } from "../context/FinanceAuth";

const TITLE = ["finance"];

export default function FinanceGate({ children }: { children: ReactNode }) {
  const { unlocked, loading, signIn } = useFinanceAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Waiting on the initial getSession(). Rendering the form here would flash a
  // login screen at someone who is already signed in.
  if (loading) {
    return (
      <div className="shell shell-loading">
        <p className="muted">Checking your session…</p>
      </div>
    );
  }

  if (unlocked) return <>{children}</>;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    const result = await signIn(password);
    setSubmitting(false);
    if (!result.ok) {
      // Deliberately generic: naming which half was wrong would tell an
      // attacker whether the account exists.
      setError("That password didn't work.");
      setPassword("");
      return;
    }
    setPassword("");
  };

  return (
    <TerminalScreen title={TITLE}>
      <form className="gate" onSubmit={submit}>
        <div className="gate-prompt">
          <span aria-hidden className="prompt-mark">$</span>
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            placeholder="Password"
            aria-label="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <button className="button" type="submit" disabled={submitting || !password}>
          {submitting ? "Unlocking…" : "Unlock"}
        </button>
      </form>
      <p role="alert" className="gate-error">{error}</p>
      <Link to="/" className="home-link">
        <span aria-hidden>{"< "}</span>Home
      </Link>
    </TerminalScreen>
  );
}
