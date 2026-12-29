import type { BlackjackPlayer, ChipRequest } from "../../lib/blackjackTypes";
import { Section, TermButton } from "../terminal";

interface Props {
  requests: ChipRequest[];
  players: BlackjackPlayer[];
  onAnswer: (requestId: string, approve: boolean) => void;
}

const ChipRequests = ({ requests, players, onAnswer }: Props) =>
  requests.length === 0 ? null : (
    <Section title="Chip requests" detail={requests.length}>
      <ul className="divide-y divide-white/15 border border-[var(--accent-month)] bg-black/80">
        {requests.map((request) => (
          <li key={request.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0 truncate">
              <b>{players.find((p) => p.id === request.player_id)?.name}</b> ${request.amount}
            </span>
            <span className="flex gap-2">
              <TermButton onClick={() => onAnswer(request.id, false)}>Deny</TermButton>
              <TermButton primary onClick={() => onAnswer(request.id, true)}>Give</TermButton>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );

export default ChipRequests;
