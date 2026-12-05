// Raw response shapes from the Sleeper API (only the fields we use).

export interface SleeperUser {
  user_id: string;
  username?: string;
  display_name: string;
  avatar: string | null;
  metadata?: { team_name?: string } & Record<string, unknown>;
}

export interface SleeperLeague {
  league_id: string;
  name: string;
  season: string;
  status: string;
  sport: string;
  draft_id: string | null;
  previous_league_id: string | null;
  total_rosters: number;
  avatar: string | null;
  roster_positions: string[];
  scoring_settings: Record<string, number>;
  settings: {
    playoff_week_start?: number;
    last_scored_leg?: number;
    leg?: number;
    league_average_match?: number;
    waiver_budget?: number;
    type?: number; // 0 redraft, 1 keeper, 2 dynasty
    num_teams?: number;
    playoff_teams?: number;
    [k: string]: unknown;
  };
}

export interface SleeperRoster {
  roster_id: number;
  owner_id: string | null;
  co_owners?: string[] | null;
  players: string[] | null;
  starters: string[] | null;
  reserve: string[] | null;
  taxi?: string[] | null;
  settings: {
    wins: number;
    losses: number;
    ties: number;
    fpts: number;
    fpts_decimal?: number;
    fpts_against?: number;
    fpts_against_decimal?: number;
    ppts?: number;
    ppts_decimal?: number;
    waiver_budget_used?: number;
    total_moves?: number;
    [k: string]: unknown;
  };
}

export interface SleeperMatchup {
  roster_id: number;
  matchup_id: number | null;
  points: number;
  starters: string[];
  starters_points: number[];
  players: string[];
  players_points: Record<string, number>;
}

export interface SleeperDraftPickRef {
  season: string;
  round: number;
  roster_id: number;
  previous_owner_id: number;
  owner_id: number;
}

export interface SleeperTransaction {
  transaction_id: string;
  type: 'trade' | 'waiver' | 'free_agent' | 'commissioner' | string;
  status: 'complete' | 'failed' | string;
  leg: number;
  created: number;
  status_updated?: number;
  roster_ids: number[];
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  draft_picks: SleeperDraftPickRef[];
  waiver_budget: { sender: number; receiver: number; amount: number }[];
  settings: { waiver_bid?: number; seq?: number } | null;
  creator: string;
  consenter_ids: number[];
}

export interface SleeperDraft {
  draft_id: string;
  type: 'snake' | 'auction' | 'linear' | string;
  status: string;
  season: string;
  settings: { rounds?: number; teams?: number; budget?: number; [k: string]: unknown };
  draft_order: Record<string, number> | null;
  slot_to_roster_id: Record<string, number> | null;
}

export interface SleeperDraftPick {
  round: number;
  pick_no: number;
  draft_slot: number;
  roster_id: number | null;
  picked_by: string;
  player_id: string;
  is_keeper: boolean | null;
  metadata: {
    first_name?: string;
    last_name?: string;
    position?: string;
    team?: string;
    amount?: string;
    [k: string]: unknown;
  };
}

export interface SleeperBracketMatch {
  r: number; // round
  m: number; // match id
  t1: number | { w: number } | { l: number } | null;
  t2: number | { w: number } | { l: number } | null;
  w: number | null;
  l: number | null;
  p?: number; // placement this match decides (1 = championship)
}

export interface SleeperPlayer {
  player_id: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  position?: string | null;
  fantasy_positions?: string[] | null;
  team?: string | null;
  age?: number | null;
  years_exp?: number | null;
  injury_status?: string | null;
}

export interface SleeperNflState {
  season: string;
  week: number;
  leg: number;
  display_week: number;
  season_type: string;
}
