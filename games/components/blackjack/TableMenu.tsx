import { useState, type CSSProperties } from "react";
import { QRCodeSVG } from "qrcode.react";
import { MONTHS, currentMonthIndex } from "@/lib/months";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { formatStanding, usesChips, type BlackjackGame, type BlackjackPlayer, type BlackjackSettings } from "../../lib/blackjackTypes";
import { Checkbox, Section, TermButton } from "../terminal";
import RulesFields from "./RulesFields";
import { TermInput } from "./TermInput";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: BlackjackGame;
  player: BlackjackPlayer;
  players: BlackjackPlayer[];
  inRound: boolean;
  soundEnabled: boolean;
  onToggleSound: (enabled: boolean) => void;
  onCopyInvite: () => void;
  onRequestChips: (amount: number) => void;
  onChangeRules: (updates: Partial<BlackjackSettings>) => void;
  onToggleSips: (playerId: string, enabled: boolean) => void;
  onRemovePlayer: (player: BlackjackPlayer) => void;
  onLeave: () => void;
}

export const inviteUrl = (code: string) =>
  `${window.location.origin}${window.location.pathname}?code=${encodeURIComponent(code)}`;

const TableMenu = (props: Props) => {
  const { game, player, players, inRound } = props;
  const [amount, setAmount] = useState("");
  const chipsEnabled = game.settings.chips_enabled ?? true;
  const chips = parseInt(amount, 10);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        className="max-h-[88dvh] max-w-lg overflow-y-auto rounded-none border-white/25 bg-black p-5 font-mono text-[#f5f5f7] sm:rounded-none"
        style={{ "--accent-month": MONTHS[currentMonthIndex()].accent } as CSSProperties}
      >
        <DialogHeader className="mb-4 text-left">
          <DialogTitle className="font-mono text-xl font-bold">Table {game.code}</DialogTitle>
          <DialogDescription className="font-mono text-sm text-white/60">Invite people, change settings or leave.</DialogDescription>
        </DialogHeader>
        <div className="min-w-0">
          <Section title="Invite">
            <div className="flex flex-wrap items-center gap-5">
              <div className="bg-white p-3">
                <QRCodeSVG value={inviteUrl(game.code)} size={132} />
              </div>
              <TermButton onClick={props.onCopyInvite}>Copy invite link</TermButton>
            </div>
          </Section>

          {!player.is_dealer && usesChips(player, chipsEnabled) && (
            <Section title="Ask for chips">
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!(chips > 0)) return;
                  props.onRequestChips(chips);
                  setAmount("");
                }}
              >
                <div className="flex gap-2">
                  {[5, 10, 50, 100].map((value) => (
                    <TermButton key={value} className="flex-1 px-1" onClick={() => setAmount(String(value))}>
                      ${value}
                    </TermButton>
                  ))}
                </div>
                <TermInput label="Amount" inputMode="numeric" maxLength={6} value={amount} onChange={(v) => setAmount(v.replace(/\D/g, ""))} />
                <TermButton type="submit" primary className="w-full" disabled={!(chips > 0)}>
                  Ask the dealer{chips > 0 ? ` for $${chips}` : ""}
                </TermButton>
              </form>
            </Section>
          )}

          <Section title="This phone">
            <Checkbox label="Sound when it's your turn" checked={props.soundEnabled} onChange={props.onToggleSound} />
          </Section>

          <Section title="Table rules">
            {!player.is_dealer && <p className="mb-2 text-sm text-white/60">Only the dealer can change these.</p>}
            <RulesFields settings={{ ...game.settings, chips_enabled: chipsEnabled }} disabled={!player.is_dealer || inRound} onChange={props.onChangeRules} />
            {player.is_dealer && inRound && <p className="mt-3 text-sm text-white/60">Rules can change once this round is over.</p>}
          </Section>

          <Section title="Players" detail={players.length}>
            <ul className="divide-y divide-white/15 border border-white/20">
              {players.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{p.name}{p.id === player.id ? " (you)" : ""}</p>
                    <p className="text-white/60">{p.is_dealer ? "dealer" : formatStanding(p, chipsEnabled)}</p>
                  </div>
                  {!p.is_dealer && (player.is_dealer || p.id === player.id) && (
                    <div className="flex items-center gap-3">
                      <Checkbox label="Sips" checked={!!p.buy_in_with_sips} disabled={inRound} onChange={(v) => props.onToggleSips(p.id, v)} />
                      {player.is_dealer && (
                        <TermButton className="px-2" disabled={inRound} onClick={() => props.onRemovePlayer(p)} aria-label={`Remove ${p.name}`}>
                          x
                        </TermButton>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <TermButton className="w-full border-[#ff5f56]/60 text-[#ff5f56]" onClick={props.onLeave}>
            Leave table
          </TermButton>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TableMenu;
