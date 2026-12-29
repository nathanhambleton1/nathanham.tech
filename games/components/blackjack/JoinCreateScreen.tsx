import type { FormEvent } from "react";
import { GamePage, Notice, Section, TermButton } from "../terminal";
import { TermInput } from "./TermInput";

const cleanName = (raw: string) => raw.toUpperCase().replace(/[^A-Z ]+/g, "").slice(0, 10);

interface JoinCreateScreenProps {
  gameCode: string;
  setGameCode: (code: string) => void;
  recentGames: string[];
  loading: boolean;
  error: string | null;
  onJoinGame: () => void;
  onCreateGame: () => void;
  onRecentGameSelect: (code: string) => void;
}

const JoinCreateScreen = (props: JoinCreateScreenProps) => {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onJoinGame();
  };
  return (
    <GamePage title="Blackjack" intro="One person deals. Everyone else joins on their own phone.">
      <Section title="Join a table">
        <form onSubmit={submit} className="space-y-3">
          <TermInput
            label="Table code"
            value={props.gameCode}
            maxLength={6}
            autoCapitalize="characters"
            onChange={(v) => props.setGameCode(v.toUpperCase())}
          />
          <TermButton type="submit" primary className="min-h-14 w-full text-lg" disabled={props.loading || !props.gameCode.trim()}>
            {props.loading ? "Looking..." : "Join table"}
          </TermButton>
          {props.error && <Notice>{props.error}</Notice>}
        </form>
        {props.recentGames.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="text-sm text-white/60">Recent:</span>
            {props.recentGames.map((code) => (
              <TermButton key={code} disabled={props.loading} onClick={() => props.onRecentGameSelect(code)}>
                {code}
              </TermButton>
            ))}
          </div>
        )}
      </Section>
      <Section title="Deal your own">
        <TermButton className="min-h-14 w-full text-lg" onClick={props.onCreateGame}>
          Create a table
        </TermButton>
      </Section>
    </GamePage>
  );
};

interface EnterNameScreenProps {
  mode: "join" | "create";
  gameCode: string;
  name: string;
  setName: (name: string) => void;
  loading: boolean;
  error: string | null;
  onSubmit: () => void;
  onBack: () => void;
}

export const EnterNameScreen = (props: EnterNameScreenProps) => (
  <GamePage
    title="Blackjack"
    intro={props.mode === "create" ? "You're the dealer at this table." : `Joining table ${props.gameCode}.`}
  >
    <Section title={props.mode === "create" ? "Dealer name" : "Your name"}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit();
        }}
      >
        <TermInput
          label="Name"
          value={props.name}
          maxLength={10}
          autoFocus
          onChange={(v) => props.setName(cleanName(v))}
        />
        {props.error && <Notice>{props.error}</Notice>}
        <div className="flex gap-3">
          <TermButton className="min-h-14" onClick={props.onBack}>
            Back
          </TermButton>
          <TermButton type="submit" primary className="min-h-14 flex-1 text-lg" disabled={props.loading || !props.name.trim()}>
            {props.loading ? "Joining..." : "Continue"}
          </TermButton>
        </div>
      </form>
    </Section>
  </GamePage>
);

export default JoinCreateScreen;
