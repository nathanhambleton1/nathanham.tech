import type { BlackjackSettings } from "../../lib/blackjackTypes";
import { Checkbox, Segments } from "../terminal";

const numbers = (values: number[]) => values.map((value) => ({ value, label: String(value) }));

interface Props {
  settings: BlackjackSettings;
  disabled?: boolean;
  onChange: (updates: Partial<BlackjackSettings>) => void;
}

/** The table rules, for a new table and for changing them later. */
const RulesFields = ({ settings, disabled, onChange }: Props) => (
  <div>
    <Checkbox label="Track chips here" hint="Off means you play with real chips." checked={settings.chips_enabled} disabled={disabled} onChange={(v) => onChange({ chips_enabled: v })} />
    <Checkbox label="Dealer hits on soft 17" checked={settings.hit_on_soft_17} disabled={disabled} onChange={(v) => onChange({ hit_on_soft_17: v })} />
    <Checkbox label="Insurance" checked={settings.insurance_enabled} disabled={disabled} onChange={(v) => onChange({ insurance_enabled: v })} />
    <Checkbox label="Double down" checked={settings.double_down_enabled} disabled={disabled} onChange={(v) => onChange({ double_down_enabled: v })} />
    <Checkbox label="Splitting" checked={settings.split_enabled} disabled={disabled} onChange={(v) => onChange({ split_enabled: v })} />
    {settings.split_enabled && (
      <div className="mt-3">
        <p className="mb-2 text-sm text-white/60">Most splits per hand</p>
        <Segments label="Most splits per hand" options={numbers([1, 2, 3, 4])} value={settings.max_splits} disabled={disabled} onChange={(v) => onChange({ max_splits: v })} />
      </div>
    )}
    <div className="mt-4">
      <p className="mb-2 text-sm text-white/60">Decks in the shoe</p>
      <Segments label="Decks in the shoe" options={numbers([1, 2, 4, 6, 8])} value={settings.num_decks} disabled={disabled} onChange={(v) => onChange({ num_decks: v })} />
    </div>
  </div>
);

export default RulesFields;
