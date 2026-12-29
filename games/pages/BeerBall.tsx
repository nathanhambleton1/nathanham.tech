import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { useLocation, useNavigate } from "react-router-dom";
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/drunkSupabase';
import { 
  Team, 
  BracketType, 
  BracketRound, 
  BracketMatch,
  TournamentSettings,
  generateSingleEliminationBracket,
  generateDoubleEliminationBracket,
  advanceWinner,
  getChampion,
  calculateTeamStats
} from "../lib/bracket-utils";
import { cn } from "@/lib/utils";
import {
  Box,
  Checkbox,
  Choices,
  GamePage,
  Notice,
  Prompt,
  Section,
  Segments,
  Tag,
  TermButton,
  TextButton,
  type Option,
} from "../components/terminal";

// Initialize Supabase client
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

type TeamMode = "random" | "skill";
type OddPlayerMode = "bench" | "redemption";
type CompetitionMode = "bracket" | "rotation";
type ScheduleMode = "round-robin-once" | "round-robin-each-game";
type BracketGameMode = "single-game" | "rotate-games" | "all-games";

type Player = {
  id: string;
  name: string;
};

type TournamentGame = {
  id: string;
  name: string;
};

type ScheduledMatch = {
  id: string;
  round: number;
  groupLabel: string;
  gameId: string;
  gameName: string;
  station: number;
  teamA: Team;
  teamB: Team;
  winnerId: string | null;
};

type PendingRedemption = {
  teamId: string;
  soloPlayer: string;
  placeholder: string;
  isResolved: boolean;
  sourceMatchId: string | null;
  resolvedPartner?: string;
};

type RoundRobinPairing = {
  teamA: Team;
  teamB: Team;
};

type BracketMatchPlan = {
  station: number;
  games: TournamentGame[];
  winners: Record<string, string | null>;
  tieBreakerWinnerId: string | null;
};

const TEAM_MODES: Option<TeamMode>[] = [
  { value: "random", label: "Random teams", hint: "Shuffle players randomly." },
  { value: "skill", label: "Skill-based teams", hint: "Balance teams by ranking players." },
];
const ODD_PLAYER_MODES: Option<OddPlayerMode>[] = [
  { value: "bench", label: "Bench the leftover player" },
  { value: "redemption", label: "Redemption mode", hint: "The leftover player gets a random partner from an opening-round losing team." },
];
const RANKINGS: Option<"throw" | "drink" | "defense">[] = [
  { value: "throw", label: "Throwing" },
  { value: "drink", label: "Drinking" },
  { value: "defense", label: "Defense" },
];
const COMPETITION_MODES: Option<CompetitionMode>[] = [
  { value: "bracket", label: "Bracket" },
  { value: "rotation", label: "Rotation" },
];
const SCHEDULE_MODES: Option<ScheduleMode>[] = [
  { value: "round-robin-once", label: "Everyone plays each team once", hint: "Matchups rotate across your selected games and stations." },
  { value: "round-robin-each-game", label: "Everyone plays each team on every game", hint: "Full game-by-game round robin. Most wins takes the tournament." },
];
const BRACKET_TYPES: Option<BracketType>[] = [
  { value: "single-elimination", label: "Single elimination", hint: "One loss and you're out." },
  { value: "double-elimination", label: "Double elimination", hint: "Upper and lower brackets. Teams must lose twice to be eliminated." },
];
const BRACKET_GAME_MODES: Option<BracketGameMode>[] = [
  { value: "single-game", label: "One game for every match" },
  { value: "rotate-games", label: "Rotate games by match", hint: "Each match gets a game based on its round and station." },
  { value: "all-games", label: "Play every game per matchup", hint: "Track a winner per game. The series winner advances." },
];
const BYE_STRATEGIES: Option<"top-seeds" | "random">[] = [
  { value: "top-seeds", label: "Top seeds get byes (recommended)" },
  { value: "random", label: "Random byes" },
];

const PRESET_GAMES = ["Beer Ball", "Dye", "Cornhole", "Darts", "Pool", "Pong"];
const REDEMPTION_PLACEHOLDER = "TBD redemption partner";

const createId = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

const createGame = (name: string): TournamentGame => ({
  id: createId("game"),
  name: name.trim(),
});

const formatTeamPlayers = (team: Team | null | undefined) => {
  if (!team) return "TBD";
  return team.players.join(" + ");
};

const replaceTeamReferences = (rounds: BracketRound[], updatedTeam: Team): BracketRound[] => {
  return rounds.map((round) => ({
    ...round,
    matches: round.matches.map((match) => ({
      ...match,
      teamA: match.teamA?.id === updatedTeam.id ? { ...updatedTeam } : match.teamA,
      teamB: match.teamB?.id === updatedTeam.id ? { ...updatedTeam } : match.teamB,
      winner: match.winner?.id === updatedTeam.id ? { ...updatedTeam } : match.winner,
      loser: match.loser?.id === updatedTeam.id ? { ...updatedTeam } : match.loser,
    })),
  }));
};

const generateRoundRobinRounds = (inputTeams: Team[]): RoundRobinPairing[][] => {
  if (inputTeams.length < 2) return [];

  const participants: (Team | null)[] = [...inputTeams];
  if (participants.length % 2 === 1) participants.push(null);

  const roundsCount = participants.length - 1;
  const half = participants.length / 2;
  const rotating = [...participants];
  const rounds: RoundRobinPairing[][] = [];

  for (let roundIndex = 0; roundIndex < roundsCount; roundIndex++) {
    const roundPairings: RoundRobinPairing[] = [];

    for (let i = 0; i < half; i++) {
      const teamA = rotating[i];
      const teamB = rotating[rotating.length - 1 - i];
      if (teamA && teamB) roundPairings.push({ teamA, teamB });
    }

    rounds.push(roundPairings);

    const fixed = rotating[0];
    const moving = rotating.slice(1);
    moving.unshift(moving.pop() ?? null);
    rotating.splice(0, rotating.length, fixed, ...moving);
  }

  return rounds;
};

const getMatchPlanScore = (match: BracketMatch, plan: BracketMatchPlan) => {
  const values = Object.values(plan.winners).filter(Boolean) as string[];
  const winsA = match.teamA ? values.filter((id) => id === match.teamA?.id).length : 0;
  const winsB = match.teamB ? values.filter((id) => id === match.teamB?.id).length : 0;

  return {
    winsA,
    winsB,
    completed: values.length,
    total: plan.games.length,
  };
};

const getPlanWinner = (match: BracketMatch, plan: BracketMatchPlan): Team | null => {
  if (!match.teamA || !match.teamB) return null;

  const score = getMatchPlanScore(match, plan);
  const majority = Math.floor(score.total / 2) + 1;

  if (score.winsA >= majority) return match.teamA;
  if (score.winsB >= majority) return match.teamB;

  if (score.completed === score.total) {
    if (score.winsA > score.winsB) return match.teamA;
    if (score.winsB > score.winsA) return match.teamB;
    if (plan.tieBreakerWinnerId === match.teamA.id) return match.teamA;
    if (plan.tieBreakerWinnerId === match.teamB.id) return match.teamB;
  }

  return null;
};

const isPlanTie = (match: BracketMatch, plan: BracketMatchPlan): boolean => {
  if (!match.teamA || !match.teamB) return false;
  const score = getMatchPlanScore(match, plan);
  return score.completed === score.total && score.winsA === score.winsB;
};

interface TeamButtonProps {
  team: Team | null | undefined;
  won: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** One side of a match. Pressing it records the win. */
const TeamButton = ({ team, won, disabled, onClick }: TeamButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={won}
    className={cn(
      "flex w-full items-center gap-[1ch] border px-3 py-2 text-left outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-month)] disabled:cursor-not-allowed",
      won
        ? "border-[var(--accent-month)] bg-[var(--accent-month)] text-black"
        : "border-white/25 enabled:hover:border-[var(--accent-month)] disabled:border-white/15 disabled:text-white/50",
    )}
  >
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-bold">{formatTeamPlayers(team)}</span>
      {team && <span className={cn("block truncate text-xs", won ? "text-black/70" : "text-white/60")}>{team.name}</span>}
    </span>
    {won && <span className="text-xs font-bold">[won]</span>}
  </button>
);

const Versus = () => <p className="py-1 text-center text-xs text-white/50">vs</p>;

interface StatsTableProps {
  rows: { team: Team; wins: number; losses: number; last: string }[];
  lastHeading: string;
}

const StatsTable = ({ rows, lastHeading }: StatsTableProps) => (
  <Box className="py-2">
    <table className="w-full text-left text-sm">
      <thead className="text-white/60">
        <tr>
          <th className="py-2 font-normal">Team</th>
          <th className="w-[5ch] py-2 text-right font-normal">W</th>
          <th className="w-[5ch] py-2 text-right font-normal">L</th>
          <th className="py-2 pl-4 text-right font-normal sm:w-[24ch]">{lastHeading}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ team, wins, losses, last }) => (
          <tr key={team.id} className="border-t border-white/15">
            <td className="py-2">
              <span className="block font-bold">{formatTeamPlayers(team)}</span>
              <span className="block text-xs text-white/60">{team.name}</span>
            </td>
            <td className="py-2 text-right">{wins}</td>
            <td className="py-2 text-right">{losses}</td>
            <td className="py-2 pl-4 text-right">{last}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </Box>
);

const PartnerTournament = () => {
  const location = useLocation();
  const navigate = useNavigate();
  
  // Check for Beer Olympics integration
  const params = new URLSearchParams(location.search);
  const olympicsGameCode = params.get('olympics');
  const olympicsEventId = params.get('event');
  const olympicsPlayers = params.get('players');
  
  // Player Management
  const [players, setPlayers] = useState<Player[]>([]);
  const [newPlayerName, setNewPlayerName] = useState("");
  
  // Team Generation
  const [teamMode, setTeamMode] = useState<TeamMode>("random");
  const [oddPlayerMode, setOddPlayerMode] = useState<OddPlayerMode>("bench");
  const [throwOrder, setThrowOrder] = useState<string[]>([]);
  const [drinkOrder, setDrinkOrder] = useState<string[]>([]);
  const [defenseOrder, setDefenseOrder] = useState<string[]>([]);
  const [activeRanking, setActiveRanking] = useState<"throw" | "drink" | "defense">("throw");
  
  // Teams
  const [teams, setTeams] = useState<Team[]>([]);
  const [leftoverPlayers, setLeftoverPlayers] = useState<string[]>([]);
  const [pendingRedemption, setPendingRedemption] = useState<PendingRedemption | null>(null);

  // Games and schedule
  const [games, setGames] = useState<TournamentGame[]>([createGame("Beer Ball")]);
  const [newGameName, setNewGameName] = useState("");
  const [bracketGameMode, setBracketGameMode] = useState<BracketGameMode>("rotate-games");
  const [primaryBracketGameId, setPrimaryBracketGameId] = useState<string>("");
  const [competitionMode, setCompetitionMode] = useState<CompetitionMode>("bracket");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("round-robin-once");
  const [rotationSchedule, setRotationSchedule] = useState<ScheduledMatch[]>([]);
  
  // Tournament Settings
  const [tournamentSettings, setTournamentSettings] = useState<TournamentSettings>({
    bracketType: "single-elimination",
    allowByes: true,
    reseedAfterRound: false,
    thirdPlaceMatch: false,
    byeStrategy: "top-seeds",
    grandFinalReset: false,
    seedingStrategy: "random",
  });
  
  // Bracket State
  const [bracketRounds, setBracketRounds] = useState<BracketRound[]>([]);
  const [bracketPlans, setBracketPlans] = useState<Record<string, BracketMatchPlan>>({});
  const [champion, setChampion] = useState<Team | null>(null);
  
  // UI State
  const [showSettings, setShowSettings] = useState(false);
  const [isDraggingTeams, setIsDraggingTeams] = useState(false);

  const effectiveTournamentSettings = useMemo<TournamentSettings>(() => {
    if (pendingRedemption && !pendingRedemption.isResolved) {
      return {
        ...tournamentSettings,
        bracketType: "single-elimination",
        grandFinalReset: false,
      };
    }
    return tournamentSettings;
  }, [pendingRedemption, tournamentSettings]);

  const teamHasPendingPlaceholder = (team: Team | null | undefined) => {
    if (!team) return false;
    return team.players.includes(REDEMPTION_PLACEHOLDER);
  };

  const isTeamPlayable = (team: Team | null | undefined) => {
    if (!team) return false;
    return team.players.length === 2 && !teamHasPendingPlaceholder(team);
  };

  // Initialize players from Beer Olympics
  useEffect(() => {
    if (olympicsPlayers && players.length === 0) {
      const names = olympicsPlayers.split(',').map(n => n.trim()).filter(Boolean);
      const initialPlayers = names.map((name, index) => ({
        id: `p-${Date.now()}-${index}`,
        name: name,
      }));
      setPlayers(initialPlayers);
      const ids = initialPlayers.map(p => p.id);
      setThrowOrder(ids);
      setDrinkOrder(ids);
      setDefenseOrder(ids);
      toast.success(`Loaded ${names.length} players from Beer Olympics`);
    }
  }, [olympicsPlayers]);

  useEffect(() => {
    if (!games.length) return;
    if (!primaryBracketGameId || !games.some(game => game.id === primaryBracketGameId)) {
      setPrimaryBracketGameId(games[0].id);
    }
  }, [games, primaryBracketGameId]);

  // Add player
  const addPlayer = () => {
    const trimmed = newPlayerName.trim();
    if (!trimmed) {
      toast.error("Please enter a player name");
      return;
    }
    if (players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("This player is already added");
      return;
    }
    const newPlayer: Player = {
      id: `p-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      name: trimmed,
    };
    setPlayers((prev) => [...prev, newPlayer]);
    setThrowOrder((prev) => [...prev, newPlayer.id]);
    setDrinkOrder((prev) => [...prev, newPlayer.id]);
    setDefenseOrder((prev) => [...prev, newPlayer.id]);
    setNewPlayerName("");
    toast.success(`${trimmed} joined!`);
  };

  const removePlayer = (id: string) => {
    const removed = players.find((p) => p.id === id);
    setPlayers((prev) => prev.filter((p) => p.id !== id));
    setThrowOrder((prev) => prev.filter((pid) => pid !== id));
    setDrinkOrder((prev) => prev.filter((pid) => pid !== id));
    setDefenseOrder((prev) => prev.filter((pid) => pid !== id));
    if (removed) toast.info(`${removed.name} removed`);
  };

  // Drag-and-drop handler for player rankings
  const onDragEndPlayers = (result: DropResult) => {
    if (!result.destination) return;
    const sourceIndex = result.source.index;
    const destIndex = result.destination.index;
    
    if (activeRanking === "throw") {
      const items = Array.from(throwOrder);
      const [moved] = items.splice(sourceIndex, 1);
      items.splice(destIndex, 0, moved);
      setThrowOrder(items);
    } else if (activeRanking === "drink") {
      const items = Array.from(drinkOrder);
      const [moved] = items.splice(sourceIndex, 1);
      items.splice(destIndex, 0, moved);
      setDrinkOrder(items);
    } else {
      const items = Array.from(defenseOrder);
      const [moved] = items.splice(sourceIndex, 1);
      items.splice(destIndex, 0, moved);
      setDefenseOrder(items);
    }
  };

  // Drag-and-drop handler for team player adjustments
  const onDragEndTeams = (result: DropResult) => {
    if (!result.destination) return;
    
    const sourceTeamId = result.source.droppableId;
    const destTeamId = result.destination.droppableId;
    const sourceIndex = result.source.index;
    const destIndex = result.destination.index;
    
    setTeams((prevTeams) => {
      const newTeams = JSON.parse(JSON.stringify(prevTeams)) as Team[];
      const sourceTeam = newTeams.find(t => t.id === sourceTeamId);
      const destTeam = newTeams.find(t => t.id === destTeamId);
      
      if (!sourceTeam || !destTeam) return prevTeams;
      
      const [movedPlayer] = sourceTeam.players.splice(sourceIndex, 1);
      destTeam.players.splice(destIndex, 0, movedPlayer);
      
      return newTeams;
    });
    
    toast.info("Team adjusted - regenerate bracket or schedule to apply changes");
  };

  // Generate teams
  const generateTeams = () => {
    if (players.length < 2) {
      toast.error("Need at least 2 players to create teams");
      return;
    }

    let generatedTeams: Team[] = [];
    let leftover: string[] = [];
    const teamSize = 2;

    if (teamMode === "random") {
      const shuffled = [...players].sort(() => Math.random() - 0.5).map((p) => p.name);
      const numTeams = Math.floor(shuffled.length / teamSize);

      if (numTeams < 1) {
        toast.error("Need at least 2 players to create a team");
        return;
      }

      for (let i = 0; i < numTeams; i++) {
        generatedTeams.push({
          id: `team-${i + 1}`,
          name: `Team ${i + 1}`,
          players: shuffled.slice(i * teamSize, (i + 1) * teamSize),
        });
      }

      leftover = shuffled.slice(numTeams * teamSize);
    } else {
      const numTeams = Math.floor(players.length / teamSize);
      if (numTeams < 1) {
        toast.error("Not enough players for teams");
        return;
      }
      
      generatedTeams = Array.from({ length: numTeams }, (_, i) => ({
        id: `team-${i + 1}`,
        name: `Team ${i + 1}`,
        players: [],
      }));

      const N = players.length;
      const scoreFromIndex = (index: number) => {
        if (index === -1) return 5;
        if (N === 1) return 5;
        return Math.round(((N - index - 1) / (N - 1)) * 9) + 1;
      };

      const ranked = players
        .map((p) => {
          const ti = throwOrder.indexOf(p.id);
          const di = drinkOrder.indexOf(p.id);
          const defe = defenseOrder.indexOf(p.id);
          const throwScore = scoreFromIndex(ti);
          const drinkScore = scoreFromIndex(di);
          const defenseScore = scoreFromIndex(defe);
          return {
            ...p,
            throwScore,
            drinkScore,
            defenseScore,
            avg: (throwScore + drinkScore + defenseScore) / 3,
          };
        })
        .sort((a, b) => b.avg - a.avg);

      let currentTeamIndex = 0;
      let direction = 1;

      const playersToAssign = ranked.slice(0, numTeams * teamSize);
      const rankedLeftover = ranked.slice(numTeams * teamSize);
      leftover = rankedLeftover.map(p => p.name);

      playersToAssign.forEach((player) => {
        generatedTeams[currentTeamIndex].players.push(player.name);

        if (direction === 1) {
          if (currentTeamIndex === numTeams - 1) {
            direction = -1;
          } else {
            currentTeamIndex++;
          }
        } else {
          if (currentTeamIndex === 0) {
            direction = 1;
          } else {
            currentTeamIndex--;
          }
        }
      });
    }

    let redemption: PendingRedemption | null = null;
    if (oddPlayerMode === "redemption" && leftover.length === 1 && generatedTeams.length >= 2) {
      const soloPlayer = leftover[0];
      const redemptionTeam: Team = {
        id: createId("team-redemption"),
        name: "Redemption Team",
        players: [soloPlayer, REDEMPTION_PLACEHOLDER],
      };
      generatedTeams = [...generatedTeams, redemptionTeam];
      redemption = {
        teamId: redemptionTeam.id,
        soloPlayer,
        placeholder: REDEMPTION_PLACEHOLDER,
        isResolved: false,
        sourceMatchId: null,
      };
      toast.info(`${soloPlayer} is waiting for a redemption partner from the first opening-round losing team`);
    } else if (leftover.length > 0) {
      toast.warning(`${leftover.join(", ")} couldn't be placed (need even number of players for 2v2)`);
    }

    setTeams(generatedTeams);
    setLeftoverPlayers(leftover);
    setPendingRedemption(redemption);
    setBracketRounds([]);
    setBracketPlans({});
    setRotationSchedule([]);
    setChampion(null);
    toast.success(`${generatedTeams.length} teams created!`);
  };

  const buildBracketPlans = (rounds: BracketRound[]): Record<string, BracketMatchPlan> => {
    const activeGames = games.filter(game => game.name.trim().length > 0);
    if (!activeGames.length) return {};

    const primaryGame = activeGames.find(game => game.id === primaryBracketGameId) ?? activeGames[0];
    const plans: Record<string, BracketMatchPlan> = {};

    rounds.forEach((round) => {
      round.matches.forEach((match, matchIndex) => {
        let matchGames: TournamentGame[] = [primaryGame];

        if (bracketGameMode === "rotate-games") {
          matchGames = [activeGames[(round.roundIndex + matchIndex) % activeGames.length]];
        } else if (bracketGameMode === "all-games") {
          matchGames = activeGames;
        }

        plans[match.id] = {
          station: matchIndex + 1,
          games: matchGames,
          winners: matchGames.reduce((acc, game) => {
            acc[game.id] = null;
            return acc;
          }, {} as Record<string, string | null>),
          tieBreakerWinnerId: null,
        };
      });
    });

    return plans;
  };

  // Generate bracket
  const generateBracket = () => {
    if (teams.length < 2) {
      toast.error("Need at least 2 teams to generate a bracket");
      return;
    }

    // Validate all teams have exactly 2 players
    const invalidTeams = teams.filter(t => t.players.length !== 2);
    if (invalidTeams.length > 0) {
      toast.error(`All teams must have exactly 2 players. Fix: ${invalidTeams.map(t => t.name).join(", ")}`);
      return;
    }

    let rounds: BracketRound[] = [];

    if (effectiveTournamentSettings.bracketType === "single-elimination") {
      rounds = generateSingleEliminationBracket(teams, effectiveTournamentSettings);
    } else {
      rounds = generateDoubleEliminationBracket(teams, effectiveTournamentSettings);
    }

    const plans = buildBracketPlans(rounds);

    setBracketRounds(rounds);
    setBracketPlans(plans);
    setChampion(null);

    if (pendingRedemption && !pendingRedemption.isResolved) {
      toast.info("Redemption slot is active. Finish any other opening-round match to fill it.");
    }

    toast.success(`${effectiveTournamentSettings.bracketType} bracket created with ${rounds.length} rounds!`);
  };

  // Set match winner
  const setMatchWinner = (matchId: string, winner: Team | null) => {
    const sourceMatch = bracketRounds.flatMap(round => round.matches).find(match => match.id === matchId);
    if (!sourceMatch) return;

    let newRounds = advanceWinner(bracketRounds, matchId, winner, effectiveTournamentSettings);
    let nextTeams = teams;
    let nextRedemption = pendingRedemption;

    if (
      winner &&
      pendingRedemption &&
      !pendingRedemption.isResolved &&
      sourceMatch.roundIndex === 0
    ) {
      const includesRedemptionTeam =
        sourceMatch.teamA?.id === pendingRedemption.teamId ||
        sourceMatch.teamB?.id === pendingRedemption.teamId;

      if (!includesRedemptionTeam) {
        const loserTeam = winner.id === sourceMatch.teamA?.id ? sourceMatch.teamB : sourceMatch.teamA;
        if (loserTeam && loserTeam.players.length > 0) {
          const randomIndex = Math.floor(Math.random() * loserTeam.players.length);
          const chosenPartner = loserTeam.players[randomIndex];
          const resolvedTeam: Team = {
            id: pendingRedemption.teamId,
            name: "Redemption Team",
            players: [pendingRedemption.soloPlayer, chosenPartner],
          };

          nextTeams = teams.map(team => team.id === pendingRedemption.teamId ? resolvedTeam : team);
          newRounds = replaceTeamReferences(newRounds, resolvedTeam);
          nextRedemption = {
            ...pendingRedemption,
            isResolved: true,
            sourceMatchId: sourceMatch.id,
            resolvedPartner: chosenPartner,
          };

          toast.success(`${pendingRedemption.soloPlayer} is now teamed with ${chosenPartner}`);
        }
      }
    }

    if (nextTeams !== teams) {
      setTeams(nextTeams);
    }
    if (nextRedemption !== pendingRedemption) {
      setPendingRedemption(nextRedemption);
    }

    setBracketRounds(newRounds);

    const newChampion = getChampion(newRounds, effectiveTournamentSettings);
    setChampion(newChampion);

    if (newChampion) {
      toast.success(`${formatTeamPlayers(newChampion)} wins the tournament`);
    }
  };

  const setBracketGameWinner = (matchId: string, gameId: string, winnerId: string | null) => {
    const match = bracketRounds.flatMap(round => round.matches).find(current => current.id === matchId);
    if (!match) return;
    const plan = bracketPlans[matchId];
    if (!plan) return;

    const updatedPlan: BracketMatchPlan = {
      ...plan,
      winners: {
        ...plan.winners,
        [gameId]: winnerId,
      },
      tieBreakerWinnerId: null,
    };

    setBracketPlans(prev => ({
      ...prev,
      [matchId]: updatedPlan,
    }));

    const autoWinner = getPlanWinner(match, updatedPlan);
    const currentWinnerId = match.winner?.id ?? null;
    const nextWinnerId = autoWinner?.id ?? null;

    if (currentWinnerId !== nextWinnerId) {
      setMatchWinner(matchId, autoWinner);
    }
  };

  const setBracketTieBreakerWinner = (matchId: string, winnerId: string | null) => {
    const match = bracketRounds.flatMap(round => round.matches).find(current => current.id === matchId);
    if (!match) return;
    const plan = bracketPlans[matchId];
    if (!plan) return;

    const updatedPlan: BracketMatchPlan = {
      ...plan,
      tieBreakerWinnerId: winnerId,
    };

    setBracketPlans(prev => ({
      ...prev,
      [matchId]: updatedPlan,
    }));

    const autoWinner = getPlanWinner(match, updatedPlan);
    setMatchWinner(matchId, autoWinner);
  };

  const resetBracketMatch = (matchId: string) => {
    setBracketPlans((prev) => {
      const plan = prev[matchId];
      if (!plan) return prev;
      return {
        ...prev,
        [matchId]: {
          ...plan,
          winners: Object.keys(plan.winners).reduce((acc, gameId) => {
            acc[gameId] = null;
            return acc;
          }, {} as Record<string, string | null>),
          tieBreakerWinnerId: null,
        },
      };
    });
    setMatchWinner(matchId, null);
  };

  const addGame = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a game name");
      return;
    }

    const exists = games.some(game => game.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      toast.info(`${trimmed} is already in the game list`);
      return;
    }

    setGames(prev => [...prev, createGame(trimmed)]);
    setRotationSchedule([]);
    if (bracketRounds.length > 0) {
      toast.info("Game list changed. Re-generate bracket to refresh match game assignments.");
    }
    toast.success(`${trimmed} added`);
  };

  const removeGame = (id: string) => {
    if (games.length <= 1) {
      toast.error("At least one game is required");
      return;
    }

    setGames(prev => prev.filter(game => game.id !== id));
    setRotationSchedule([]);
    if (bracketRounds.length > 0) {
      toast.info("Game list changed. Re-generate bracket to refresh match game assignments.");
    }
  };

  const addCustomGame = () => {
    addGame(newGameName);
    setNewGameName("");
  };

  const generateRotation = () => {
    if (teams.length < 2) {
      toast.error("Need at least 2 teams to generate a schedule");
      return;
    }

    const invalidTeam = teams.find(team => team.players.length !== 2 || teamHasPendingPlaceholder(team));
    if (invalidTeam) {
      toast.error("Every scheduled team must have 2 named players");
      return;
    }

    const activeGames = games.filter(game => game.name.trim().length > 0);
    if (activeGames.length === 0) {
      toast.error("Add at least one game first");
      return;
    }

    const baseRounds = generateRoundRobinRounds(teams);
    if (baseRounds.length === 0) {
      toast.error("Could not generate schedule");
      return;
    }

    const scheduled: ScheduledMatch[] = [];
    let matchCounter = 1;

    if (scheduleMode === "round-robin-once") {
      baseRounds.forEach((pairings, roundIndex) => {
        pairings.forEach((pairing, matchIndex) => {
          const game = activeGames[(roundIndex + matchIndex) % activeGames.length];
          scheduled.push({
            id: `schedule-${matchCounter++}`,
            round: roundIndex + 1,
            groupLabel: `Round ${roundIndex + 1}`,
            gameId: game.id,
            gameName: game.name,
            station: matchIndex + 1,
            teamA: pairing.teamA,
            teamB: pairing.teamB,
            winnerId: null,
          });
        });
      });
    } else {
      let roundCounter = 1;
      activeGames.forEach((game) => {
        baseRounds.forEach((pairings, roundIndex) => {
          pairings.forEach((pairing, matchIndex) => {
            scheduled.push({
              id: `schedule-${matchCounter++}`,
              round: roundCounter,
              groupLabel: `${game.name} - Round ${roundIndex + 1}`,
              gameId: game.id,
              gameName: game.name,
              station: matchIndex + 1,
              teamA: pairing.teamA,
              teamB: pairing.teamB,
              winnerId: null,
            });
          });
          roundCounter++;
        });
      });
    }

    setRotationSchedule(scheduled);
    toast.success(`Scheduled ${scheduled.length} matches across ${activeGames.length} game(s)`);
  };

  const setRotationWinner = (matchId: string, winnerId: string | null) => {
    setRotationSchedule(prev => prev.map(match => (
      match.id === matchId ? { ...match, winnerId } : match
    )));
  };

  const scheduleRounds = useMemo(() => {
    const grouped = new Map<number, { label: string; matches: ScheduledMatch[] }>();

    [...rotationSchedule]
      .sort((a, b) => a.round - b.round || a.station - b.station)
      .forEach((match) => {
        if (!grouped.has(match.round)) {
          grouped.set(match.round, { label: match.groupLabel, matches: [match] });
          return;
        }
        grouped.get(match.round)!.matches.push(match);
      });

    return Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([round, data]) => ({ round, ...data }));
  }, [rotationSchedule]);

  const rotationStandings = useMemo(() => {
    const standings = teams.reduce((acc, team) => {
      acc[team.id] = {
        team,
        wins: 0,
        losses: 0,
        played: 0,
      };
      return acc;
    }, {} as Record<string, { team: Team; wins: number; losses: number; played: number }>);

    rotationSchedule.forEach((match) => {
      if (!match.winnerId) return;
      const loserId = match.winnerId === match.teamA.id ? match.teamB.id : match.teamA.id;
      standings[match.winnerId].wins += 1;
      standings[match.winnerId].played += 1;
      standings[loserId].losses += 1;
      standings[loserId].played += 1;
    });

    return Object.values(standings).sort(
      (a, b) => b.wins - a.wins || a.losses - b.losses || a.team.name.localeCompare(b.team.name)
    );
  }, [rotationSchedule, teams]);

  const rotationChampion = useMemo(() => {
    if (rotationSchedule.length === 0) return null;
    if (rotationSchedule.some(match => !match.winnerId)) return null;
    return rotationStandings[0]?.team ?? null;
  }, [rotationSchedule, rotationStandings]);

  // Update tournament setting
  const updateSetting = <K extends keyof TournamentSettings>(
    key: K,
    value: TournamentSettings[K]
  ) => {
    setTournamentSettings(prev => ({ ...prev, [key]: value }));
    
    // Regenerate bracket if it exists
    if (bracketRounds.length > 0) {
      toast.info("Settings changed - regenerate bracket to apply");
    }
  };

  const sendOlympicsResults = async () => {
    try {
      // Calculate points based on tournament performance
      const teamPoints: Record<string, number> = {};
      
      teams.forEach((team) => {
        const stats = calculateTeamStats(bracketRounds, team, effectiveTournamentSettings);
        // Award points: 10 per win, bonus for champion
        let points = stats.wins * 10;
        if (team.id === champion.id) {
          points += 50; // Champion bonus
        }
        teamPoints[team.id] = points;
      });

      // Assign points to players
      const playerScores: Record<string, number> = {};
      teams.forEach((team) => {
        const teamScore = teamPoints[team.id] || 0;
        team.players.forEach((playerName) => {
          playerScores[playerName] = teamScore;
        });
      });

      // Get event and players from Beer Olympics
      const { data: eventData } = await supabase
        .from('beer_olympics_events')
        .select('*, beer_olympics_games!inner(id)')
        .eq('id', olympicsEventId)
        .single();

      if (!eventData) throw new Error('Event not found');

      const { data: olympicsPlayersData } = await supabase
        .from('beer_olympics_players')
        .select('*')
        .eq('game_id', eventData.beer_olympics_games.id);

      if (!olympicsPlayersData) throw new Error('Players not found');

      // Insert scores
      const scoresToInsert = olympicsPlayersData.map(p => ({
        event_id: olympicsEventId,
        player_id: p.id,
        points: playerScores[p.name] || 0,
        notes: `Tournament - ${teams.find(t => t.players.includes(p.name))?.name || 'Unknown'}`,
      }));

      const { error: scoreErr } = await supabase
        .from('beer_olympics_scores')
        .insert(scoresToInsert);

      if (scoreErr) throw scoreErr;

      // Update player totals
      for (const p of olympicsPlayersData) {
        const score = playerScores[p.name] || 0;
        await supabase
          .from('beer_olympics_players')
          .update({ total_points: p.total_points + score })
          .eq('id', p.id);
      }

      toast.success('Results sent to Beer Olympics!');

      setTimeout(() => {
        navigate(`/games/beer-olympics?code=${olympicsGameCode}`);
      }, 1500);

    } catch (err) {
      console.error('Send results error:', err);
      toast.error('Failed to send results');
    }
  };

  const rankingOrders = { throw: throwOrder, drink: drinkOrder, defense: defenseOrder };
  const redemptionPending = !!pendingRedemption && !pendingRedemption.isResolved;

  return (
    <GamePage
      title="Partner Tournament"
      intro="Create teams, schedule multiple games and track winners."
      wide
    >
      <Section title="1. Players" detail={players.length}>
        <Prompt label="Player name" value={newPlayerName} maxLength={20} onChange={setNewPlayerName} onSubmit={addPlayer} />
        {players.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {players.map((player) => (
              <Tag key={player.id} name={player.name} onRemove={() => removePlayer(player.id)} />
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-white/60">No players yet. Add some to get started.</p>
        )}
      </Section>

      <Section title="2. Team setup">
        <div className="grid gap-6 md:grid-cols-2">
          <Choices label="How to make teams" options={TEAM_MODES} value={teamMode} onChange={setTeamMode} />
          <Choices label="If there's an odd player" options={ODD_PLAYER_MODES} value={oddPlayerMode} onChange={setOddPlayerMode} />
        </div>

        {teamMode === "skill" && (
          <Box className="mt-6">
            <Segments label="Skill to rank" options={RANKINGS} value={activeRanking} onChange={setActiveRanking} />
            <p className="my-4 text-xs leading-relaxed text-white/60">
              Drag to rank from best (top) to least skilled (bottom). Teams are balanced with a snake draft.
            </p>
            <DragDropContext onDragEnd={onDragEndPlayers}>
              <Droppable droppableId={activeRanking}>
                {(provided) => (
                  <div {...provided.droppableProps} ref={provided.innerRef}>
                    {rankingOrders[activeRanking].map((pid, index) => {
                      const player = players.find((p) => p.id === pid);
                      if (!player) return null;
                      return (
                        <Draggable key={pid} draggableId={pid} index={index}>
                          {(prov, snap) => (
                            <div
                              ref={prov.innerRef}
                              {...prov.draggableProps}
                              {...prov.dragHandleProps}
                              className={cn(
                                "mb-2 flex min-h-11 items-center gap-[1ch] border bg-black px-3 text-sm outline-none hover:border-[var(--accent-month)] focus-visible:border-[var(--accent-month)]",
                                snap.isDragging ? "border-[var(--accent-month)]" : "border-white/25",
                              )}
                            >
                              <span aria-hidden className="text-white/50">::</span>
                              <span className="w-[3ch] text-white/60">{index + 1}.</span>
                              <span className="min-w-0 truncate font-bold">{player.name}</span>
                            </div>
                          )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          </Box>
        )}

        <TermButton primary onClick={generateTeams} disabled={players.length < 2} className="mt-6 w-full">
          Generate teams
        </TermButton>
      </Section>

      {teams.length > 0 && (
        <Section title="3. Teams" detail={teams.length}>
          <div className="mb-4 space-y-2 empty:hidden">
            {leftoverPlayers.length > 0 && <Notice>Leftover: {leftoverPlayers.join(", ")}</Notice>}
            {redemptionPending && (
              <Notice>
                {pendingRedemption.soloPlayer} is waiting for a partner from the first completed opening-round loss.
              </Notice>
            )}
            {pendingRedemption?.isResolved && (
              <Notice>
                Redemption team: {pendingRedemption.soloPlayer} + {pendingRedemption.resolvedPartner}
              </Notice>
            )}
            {isDraggingTeams && <Notice>Drag players between teams, then lock the teams when you're done.</Notice>}
          </div>

          <DragDropContext onDragEnd={onDragEndTeams}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {teams.map((team) => (
                <Droppable key={team.id} droppableId={team.id} isDropDisabled={!isDraggingTeams}>
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={cn(
                        "border bg-black/80 p-4",
                        snapshot.isDraggingOver && isDraggingTeams ? "border-[var(--accent-month)]" : "border-white/20",
                      )}
                    >
                      <div className="mb-2 flex justify-between gap-2 text-sm text-white/60">
                        <h3>{team.name}</h3>
                        <span>{team.players.length}/2</span>
                      </div>
                      {team.players.map((player, idx) => (
                        <Draggable
                          key={`${team.id}-${player}`}
                          draggableId={`${team.id}-${player}`}
                          index={idx}
                          isDragDisabled={!isDraggingTeams}
                        >
                          {(prov, snap) => (
                            <div
                              ref={prov.innerRef}
                              {...prov.draggableProps}
                              {...prov.dragHandleProps}
                              className={cn(
                                "flex min-h-10 items-center gap-[1ch] border bg-black font-bold outline-none focus-visible:border-[var(--accent-month)]",
                                isDraggingTeams ? "mb-2 cursor-grab px-3 active:cursor-grabbing" : "border-transparent bg-transparent",
                                isDraggingTeams && (snap.isDragging ? "border-[var(--accent-month)]" : "border-white/25"),
                              )}
                            >
                              {isDraggingTeams && <span aria-hidden className="text-white/50">::</span>}
                              <span className="min-w-0 truncate">{player}</span>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              ))}
            </div>
          </DragDropContext>

          <div className="mt-4 flex gap-3">
            <TermButton onClick={() => setIsDraggingTeams(!isDraggingTeams)} className="flex-1">
              {isDraggingTeams ? "Lock teams" : "Adjust teams"}
            </TermButton>
            <TermButton onClick={generateTeams} className="flex-1">
              Regenerate
            </TermButton>
          </div>
        </Section>
      )}

      <Section title="4. Games" detail={games.length}>
        <Prompt label="Add a game" value={newGameName} onChange={setNewGameName} onSubmit={addCustomGame} />
        <ul className="mt-4 flex flex-wrap gap-2">
          {games.map((game) => (
            <Tag key={game.id} name={game.name} onRemove={() => removeGame(game.id)} />
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-x-[2ch]">
          <span className="text-sm text-white/60">Quick add:</span>
          {PRESET_GAMES.filter((preset) => !games.some((game) => game.name.toLowerCase() === preset.toLowerCase())).map((preset) => (
            <TextButton key={preset} onClick={() => addGame(preset)} className="text-white/80">
              +{preset}
            </TextButton>
          ))}
        </div>
      </Section>

      {teams.length >= 2 && (
        <Section title="5. Competition mode">
          <Segments label="Competition mode" options={COMPETITION_MODES} value={competitionMode} onChange={setCompetitionMode} />
          {competitionMode === "bracket" ? (
            <p className="mt-4 text-sm text-white/60">Set the bracket options below, then generate a bracket.</p>
          ) : (
            <div className="mt-6">
              <Choices label="Rotation format" options={SCHEDULE_MODES} value={scheduleMode} onChange={setScheduleMode} />
              <TermButton primary onClick={generateRotation} className="mt-6 w-full">
                Generate rotation schedule
              </TermButton>
            </div>
          )}
        </Section>
      )}

      {teams.length >= 2 && competitionMode === "bracket" && (
        <Section title="6. Bracket settings">
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <Choices
                label="Bracket type"
                options={BRACKET_TYPES}
                value={effectiveTournamentSettings.bracketType}
                onChange={(value) => updateSetting("bracketType", value)}
                disabled={redemptionPending}
              />
              {redemptionPending && (
                <Notice className="mt-2">Redemption mode forces single elimination until the partner is assigned.</Notice>
              )}
            </div>
            <div>
              <Choices label="Which game each match plays" options={BRACKET_GAME_MODES} value={bracketGameMode} onChange={setBracketGameMode} />
              {bracketGameMode === "single-game" && (
                <div className="mt-4">
                  <Choices
                    label="Bracket game"
                    options={games.map((game) => ({ value: game.id, label: game.name }))}
                    value={primaryBracketGameId}
                    onChange={setPrimaryBracketGameId}
                  />
                </div>
              )}
              {bracketRounds.length > 0 && <Notice className="mt-2">Regenerate the bracket after changing which games are played.</Notice>}
            </div>
          </div>

          <TextButton aria-expanded={showSettings} onClick={() => setShowSettings(!showSettings)} className="mt-6 min-h-11 font-bold">
            [{showSettings ? "-" : "+"}] Advanced options
          </TextButton>
          {showSettings && (
            <Box className="mt-2">
              <Checkbox
                label="Allow byes"
                hint="Teams with byes advance automatically if the bracket isn't a power of 2."
                checked={tournamentSettings.allowByes}
                onChange={(checked) => updateSetting("allowByes", checked)}
              />
              {tournamentSettings.allowByes && (
                <div className="mb-2 ml-[4ch]">
                  <Choices
                    label="Who gets byes"
                    options={BYE_STRATEGIES}
                    value={tournamentSettings.byeStrategy === "random" ? "random" : "top-seeds"}
                    onChange={(value) => updateSetting("byeStrategy", value)}
                  />
                </div>
              )}
              {tournamentSettings.bracketType === "single-elimination" && (
                <Checkbox
                  label="Third place match"
                  hint="Semi-final losers play for 3rd place."
                  checked={tournamentSettings.thirdPlaceMatch}
                  onChange={(checked) => updateSetting("thirdPlaceMatch", checked)}
                />
              )}
              {tournamentSettings.bracketType === "double-elimination" && (
                <Checkbox
                  label="Grand final reset"
                  hint="If the lower bracket winner takes the grand final, a second final decides the champion."
                  checked={tournamentSettings.grandFinalReset}
                  onChange={(checked) => updateSetting("grandFinalReset", checked)}
                />
              )}
              <Checkbox
                label="Re-seed after each round (coming soon)"
                hint="Highest remaining seed always plays lowest."
                checked={tournamentSettings.reseedAfterRound}
                onChange={(checked) => updateSetting("reseedAfterRound", checked)}
                disabled
              />
            </Box>
          )}

          <TermButton primary onClick={generateBracket} className="mt-6 w-full">
            Generate {effectiveTournamentSettings.bracketType === "single-elimination" ? "single" : "double"} elimination bracket
          </TermButton>
        </Section>
      )}

      {bracketRounds.length > 0 && (
        <Section title="Bracket" detail={`${bracketRounds.length} rounds`}>
          {redemptionPending && (
            <Notice className="mb-4">
              Matches with the redemption team are locked until another opening-round match finishes.
            </Notice>
          )}

          <div className="space-y-8">
            {bracketRounds.map((round) => {
              // Byes are listed by name instead of drawn as matches.
              const actualMatches = round.matches.filter((m) => {
                if (m.isBye) return false;
                if (m.teamA && m.teamB) return true;
                if (!m.teamA && !m.teamB) return true;
                return !m.winner;
              });
              const byeMatches = round.matches.filter((m) => m.isBye && m.winner);

              return (
                <div key={`round-${round.roundIndex}`}>
                  <div className="mb-3 flex items-baseline justify-between gap-4">
                    <h3 className="font-bold">
                      {round.roundName}
                      {round.isLowerBracket && <span className="font-normal text-white/60"> (lower bracket)</span>}
                    </h3>
                    <span className="shrink-0 text-sm text-white/60">
                      {actualMatches.length} {actualMatches.length === 1 ? "match" : "matches"}
                    </span>
                  </div>
                  {byeMatches.length > 0 && (
                    <Notice className="mb-3">
                      {byeMatches.map((m) => m.winner?.name).join(", ")} {byeMatches.length === 1 ? "has a bye and advances" : "have byes and advance"}
                    </Notice>
                  )}

                  <div className="grid gap-3 md:grid-cols-2">
                    {actualMatches.map((match) => {
                      const plan = bracketPlans[match.id];
                      const planScore = plan ? getMatchPlanScore(match, plan) : null;
                      const playable = isTeamPlayable(match.teamA) && isTeamPlayable(match.teamB);
                      const requiresTieBreaker = bracketGameMode === "all-games" && !!plan && isPlanTie(match, plan);
                      const canSetWinner = playable && (bracketGameMode !== "all-games" || requiresTieBreaker);
                      const pickWinner = (team: Team | null | undefined) => {
                        if (!team) return;
                        if (bracketGameMode === "all-games") setBracketTieBreakerWinner(match.id, team.id);
                        else setMatchWinner(match.id, team);
                      };

                      return (
                        <Box key={match.id}>
                          {plan && (
                            <div className="mb-3 flex justify-between gap-4 text-xs text-white/60">
                              <span className="truncate">
                                {plan.games.length === 1 ? plan.games[0].name : `${plan.games.length} games in series`}
                              </span>
                              <span className="shrink-0">Station {plan.station}</span>
                            </div>
                          )}

                          <TeamButton
                            team={match.teamA}
                            won={!!match.teamA && match.winner?.id === match.teamA.id}
                            disabled={!canSetWinner}
                            onClick={() => pickWinner(match.teamA)}
                          />
                          <Versus />
                          <TeamButton
                            team={match.teamB}
                            won={!!match.teamB && match.winner?.id === match.teamB.id}
                            disabled={!canSetWinner}
                            onClick={() => pickWinner(match.teamB)}
                          />

                          {bracketGameMode === "all-games" && plan && planScore && match.teamA && match.teamB && (
                            <div className="mt-4 space-y-2">
                              {plan.games.map((game) => (
                                <div key={game.id}>
                                  <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                                    <span className="truncate">{game.name}</span>
                                    {plan.winners[game.id] && (
                                      <TextButton
                                        onClick={() => setBracketGameWinner(match.id, game.id, null)}
                                        className="min-h-7 text-xs"
                                      >
                                        Clear
                                      </TextButton>
                                    )}
                                  </div>
                                  <Segments
                                    label={`${game.name} winner`}
                                    options={[match.teamA!, match.teamB!].map((team) => ({ value: team.id, label: team.name }))}
                                    value={plan.winners[game.id] ?? ""}
                                    onChange={(teamId) => setBracketGameWinner(match.id, game.id, teamId)}
                                    disabled={!playable}
                                  />
                                </div>
                              ))}
                              <p className="text-xs text-white/60">
                                Series {planScore.winsA}-{planScore.winsB}, {planScore.completed} of {planScore.total} played
                              </p>
                              {requiresTieBreaker && <Notice>Series tied. Pick the tiebreak winner above.</Notice>}
                            </div>
                          )}

                          {match.winner && (
                            <TextButton onClick={() => resetBracketMatch(match.id)} className="mt-2 w-full text-xs">
                              Reset match
                            </TextButton>
                          )}
                        </Box>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {champion && (
              <div className="border-2 border-[var(--accent-month)] bg-black/80 p-6 text-center">
                <h3 className="text-sm text-[var(--accent-month)]">*** Bracket champion ***</h3>
                <p className="mt-3 text-2xl font-bold">{formatTeamPlayers(champion)}</p>
                <p className="mt-1 text-sm text-white/60">{champion.name}</p>
                {olympicsGameCode && olympicsEventId && (
                  <TermButton primary onClick={sendOlympicsResults} className="mt-6">
                    Send results to Beer Olympics
                  </TermButton>
                )}
              </div>
            )}
          </div>

          <TermButton onClick={generateBracket} className="mt-4 w-full">
            Regenerate bracket
          </TermButton>
        </Section>
      )}

      {rotationSchedule.length > 0 && (
        <Section title="Rotation schedule" detail={`${rotationSchedule.length} matches`}>
          <div className="space-y-8">
            {scheduleRounds.map((group) => (
              <div key={`schedule-round-${group.round}`}>
                <h3 className="mb-3 font-bold">{group.label}</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {group.matches.map((match) => (
                    <Box key={match.id}>
                      <div className="mb-3 flex justify-between gap-4 text-xs text-white/60">
                        <span className="truncate">{match.gameName}</span>
                        <span className="shrink-0">Station {match.station}</span>
                      </div>
                      <TeamButton
                        team={match.teamA}
                        won={match.winnerId === match.teamA.id}
                        onClick={() => setRotationWinner(match.id, match.teamA.id)}
                      />
                      <Versus />
                      <TeamButton
                        team={match.teamB}
                        won={match.winnerId === match.teamB.id}
                        onClick={() => setRotationWinner(match.id, match.teamB.id)}
                      />
                      {match.winnerId && (
                        <TextButton onClick={() => setRotationWinner(match.id, null)} className="mt-2 w-full text-xs">
                          Reset match
                        </TextButton>
                      )}
                    </Box>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <TermButton onClick={generateRotation} className="mt-4 w-full">
            Regenerate schedule
          </TermButton>
        </Section>
      )}

      {rotationSchedule.length > 0 && (
        <Section title="Standings">
          {rotationChampion && (
            <div className="mb-4 border-2 border-[var(--accent-month)] bg-black/80 p-6 text-center">
              <h3 className="text-sm text-[var(--accent-month)]">*** Most wins ***</h3>
              <p className="mt-3 text-2xl font-bold">{formatTeamPlayers(rotationChampion)}</p>
              <p className="mt-1 text-sm text-white/60">{rotationChampion.name}</p>
            </div>
          )}
          <StatsTable
            rows={rotationStandings.map(({ team, wins, losses, played }) => ({ team, wins, losses, last: String(played) }))}
            lastHeading="Played"
          />
        </Section>
      )}

      {bracketRounds.length > 0 && (
        <Section title="Team stats">
          <StatsTable
            rows={teams.map((team) => {
              const { wins, losses, placement } = calculateTeamStats(bracketRounds, team, effectiveTournamentSettings);
              return { team, wins, losses, last: String(placement) };
            })}
            lastHeading="Status"
          />
        </Section>
      )}
    </GamePage>
  );
};

export default PartnerTournament;
