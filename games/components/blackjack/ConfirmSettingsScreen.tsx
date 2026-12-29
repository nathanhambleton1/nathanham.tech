import type { BlackjackSettings } from "../../lib/blackjackTypes";
import { GamePage, Notice, Section, TermButton } from "../terminal";
import RulesFields from "./RulesFields";

interface Props {
  settings: BlackjackSettings;
  onChange: (updates: Partial<BlackjackSettings>) => void;
  loading: boolean;
  error: string | null;
  onConfirm: () => void;
  onBack: () => void;
}

const ConfirmSettingsScreen = ({ settings, onChange, loading, error, onConfirm, onBack }: Props) => (
  <GamePage title="Blackjack" intro="Pick the rules for your table. You can change them later.">
    <Section title="Table rules">
      <RulesFields settings={settings} onChange={onChange} />
    </Section>
    {error && <Notice className="mb-3">{error}</Notice>}
    <div className="flex gap-3">
      <TermButton className="min-h-14" onClick={onBack}>
        Back
      </TermButton>
      <TermButton primary className="min-h-14 flex-1 text-lg" onClick={onConfirm} disabled={loading}>
        {loading ? "Creating..." : "Create table"}
      </TermButton>
    </div>
  </GamePage>
);

export default ConfirmSettingsScreen;
