import type { PlayerInfo } from '../api/sleeper';
import type { SleeperBracketMatch, SleeperDraft, SleeperLeague, SleeperRoster, SleeperTransaction } from '../api/types';

export interface Team {
  rosterId: number;
  ownerId: string | null;
  name: string;
  manager: string;
  avatar: string | null;
}

/** One team's result in one week. */
export interface TeamWeek {
  week: number;
  rosterId: number;
  matchupId: number | null;
  points: number;
  starters: string[]; // aligned with `slots` ("0" = empty slot)
  startersPoints: number[];
  players: string[]; // everyone on the roster that week (starters + bench + IR)
  playersPoints: Record<string, number>;
  opponent: number | null; // roster id of the opponent, if paired
  oppPoints: number | null;
}

export interface DraftPickN {
  pickNo: number;
  round: number;
  slot: number;
  rosterId: number;
  playerId: string;
  keeper: boolean;
  amount: number | null; // auction price
  label: string; // fallback display name from pick metadata
  pos: string;
}

export interface TxnN {
  id: string;
  type: string;
  status: string;
  leg: number;
  created: number;
  rosterIds: number[];
  adds: Record<string, number>;
  drops: Record<string, number>;
  picks: SleeperTransaction['draft_picks'];
  /** FAAB dollars that changed hands in a trade. */
  faab: { from: number; to: number; amount: number }[];
  bid: number | null;
}

export type Source = 'draft' | 'initial_draft' | 'rookie_draft' | 'keeper' | 'waiver' | 'free_agent' | 'trade' | 'commissioner' | 'carried';

export interface SeasonData {
  leagueId: string;
  name: string;
  season: string;
  status: string;
  isDemo: boolean;
  league: SleeperLeague;
  scoring: Record<string, number>;
  rosterPositions: string[];
  /** Starting slots only (no BN / IR / TAXI), same order as `starters` arrays. */
  slots: string[];
  teams: Team[];
  teamById: Map<number, Team>;
  playoffStart: number;
  /** Scored weeks in the regular season. */
  regularWeeks: number[];
  /** Scored playoff weeks. */
  playoffWeeks: number[];
  lastScored: number;
  medianScoring: boolean;
  matchups: TeamWeek[];
  byWeek: Map<number, TeamWeek[]>;
  rosters: SleeperRoster[];
  transactions: TxnN[];
  draft: SleeperDraft | null;
  picks: DraftPickN[];
  players: Record<string, PlayerInfo>;
  winnersBracket: SleeperBracketMatch[];
  losersBracket: SleeperBracketMatch[];
}

/** Optional per-week projected points (league scoring), keyed by week then player. */
export type Projections = Map<number, Map<string, number>>;
/** Full-season actual points per player straight from weekly stats (includes weeks unrostered). */
export type StatPoints = Map<string, number>;

export function playerOf(d: Pick<SeasonData, 'players'>, id: string): PlayerInfo {
  return d.players[id] ?? { id, name: id, pos: '?', positions: ['?'], team: 'FA', age: null, exp: null };
}

export function teamName(d: Pick<SeasonData, 'teamById'>, rosterId: number): string {
  return d.teamById.get(rosterId)?.name ?? `Team ${rosterId}`;
}

export const SOURCE_LABEL: Record<Source, string> = {
  draft: 'Draft',
  initial_draft: 'Initial draft',
  rookie_draft: 'Rookie draft',
  keeper: 'Keeper',
  waiver: 'Waiver',
  free_agent: 'Free agent',
  trade: 'Trade',
  commissioner: 'Commissioner',
  carried: 'Unknown origin',
};
