import { cn } from "@/lib/utils";
import { orderPlayers } from "../../lib/blackjackRules";
import { formatStanding, usesChips, type BlackjackGame, type BlackjackPlayer, type ChipRequest } from "../../lib/blackjackTypes";
import { Section, TermButton } from "../terminal";
import ChipRequests from "./ChipRequests";

interface LobbyScreenProps {
  game: BlackjackGame;
  player: BlackjackPlayer;
  players: BlackjackPlayer[];
  chipRequests: ChipRequest[];
  onAnswerChipRequest: (requestId: string, approve: boolean) => void;
  onGiveChips: (playerId: string, amount: number) => void;
  onReorder: (playerIds: string[]) => void;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

const Stats = ({ stats }: { stats: BlackjackPlayer }) => {
  const rows: [string, string | number][] = [
    ["Hands", stats.hands_played],
    ["Won", stats.hands_won],
    ["Lost", stats.hands_lost],
    ["Pushes", stats.hands_pushed],
    ["Blackjacks", stats.blackjacks],
    ["Busts", stats.busts],
    ["Hits", stats.times_hit],
    ["Stands", stats.times_stood],
    ["Doubles", stats.times_doubled],
    ["Splits", stats.times_split],
    ["Insurance", stats.times_insurance],
    ["Wagered", `$${stats.total_wagered}`],
    ["Total won", `$${stats.total_won}`],
    ["Total lost", `$${stats.total_lost}`],
    ["Biggest win", `$${stats.biggest_win}`],
    ["Biggest bet", `$${stats.biggest_bet}`],
    ["Streak", signed(stats.current_streak)],
    ["Best streak", signed(stats.best_streak)],
    ["Worst streak", signed(stats.worst_streak)],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-8 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-[1ch] py-1">
          <dt className="text-white/60">{label}</dt>
          <span aria-hidden className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-right text-white/25">{".".repeat(80)}</span>
          <dd className="font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
};

const LobbyScreen = ({ game, player, players, chipRequests, onAnswerChipRequest, onGiveChips, onReorder }: LobbyScreenProps) => {
  const isDealer = player.is_dealer;
  const chipsEnabled = game.settings.chips_enabled ?? true;
  const seats = orderPlayers(game.turn_order, players.filter((p) => !p.is_dealer));

  const move = (index: number, by: number) => {
    const ids = seats.map((p) => p.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    onReorder(ids);
  };

  return (
    <div className="mx-auto w-full max-w-xl">
      {isDealer && chipsEnabled && <ChipRequests requests={chipRequests} players={players} onAnswer={onAnswerChipRequest} />}

      <Section title="Players" detail={seats.length}>
        {seats.length === 0 ? (
          <p className="text-sm text-white/60">
            Nobody yet. Share the code <b className="text-[var(--accent-month)]">{game.code}</b>, or open the menu for a QR code.
          </p>
        ) : (
          <ol className="divide-y divide-white/15 border border-white/20 bg-black/80">
            {seats.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className={cn("truncate font-bold", !p.is_online && "text-white/40")}>
                    <span className="text-white/40">{i + 1}.</span> {p.name}
                    {p.id === player.id ? " (you)" : ""}
                    {!p.is_online && <span className="font-normal"> left</span>}
                  </p>
                  <p className="text-sm text-white/60">{formatStanding(p, chipsEnabled)}</p>
                </div>
                {isDealer && (
                  <div className="flex gap-1">
                    {usesChips(p, chipsEnabled) &&
                      [5, 10].map((amount) => (
                        <TermButton key={amount} className="px-2" onClick={() => onGiveChips(p.id, amount)} aria-label={`Give ${p.name} $${amount}`}>
                          +${amount}
                        </TermButton>
                      ))}
                    {seats.length > 1 && (
                      <>
                        <TermButton className="px-3" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.name} up`}>↑</TermButton>
                        <TermButton className="px-3" disabled={i === seats.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.name} down`}>↓</TermButton>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        {isDealer && seats.length > 1 && <p className="mt-2 text-sm text-white/60">Cards are dealt in this order.</p>}
      </Section>

      <Section title={isDealer ? "Your dealer stats" : "Your stats"}>
        <Stats stats={player} />
      </Section>

      <Section title="Table rules">
        <p className="text-sm leading-relaxed text-white/80">
          {game.settings.num_decks} {game.settings.num_decks === 1 ? "deck" : "decks"}. Blackjack pays 3 to 2. Dealer{" "}
          {game.settings.hit_on_soft_17 ? "hits" : "stands"} on soft 17. Double down {game.settings.double_down_enabled ? "on" : "off"}, splitting{" "}
          {game.settings.split_enabled ? `up to ${game.settings.max_splits}` : "off"}, insurance {game.settings.insurance_enabled ? "on" : "off"}.
        </p>
      </Section>
    </div>
  );
};

export default LobbyScreen;
