import { sleeper, loadPlayerDictionary, type PlayerInfo } from '../api/sleeper';
import type {
  SleeperBracketMatch, SleeperDraft, SleeperDraftPick, SleeperLeague, SleeperMatchup,
  SleeperRoster, SleeperTransaction, SleeperUser,
} from '../api/types';
import { leaguePositions } from '../analytics/lineup';
import type { DraftPickN, SeasonData, Team, TeamWeek, TxnN } from './model';

/** Anything that can answer Sleeper-shaped requests. The demo league implements this too. */
export interface Source {
  league(id: string): Promise<SleeperLeague | null>;
  users(id: string): Promise<SleeperUser[] | null>;
  rosters(id: string): Promise<SleeperRoster[] | null>;
  matchups(id: string, week: number): Promise<SleeperMatchup[] | null>;
  transactions(id: string, week: number): Promise<SleeperTransaction[] | null>;
  winnersBracket(id: string): Promise<SleeperBracketMatch[] | null>;
  losersBracket(id: string): Promise<SleeperBracketMatch[] | null>;
  draft(id: string): Promise<SleeperDraft | null>;
  draftPicks(id: string): Promise<SleeperDraftPick[] | null>;
}

export const MAX_WEEK = 18;
const NON_STARTING = new Set(['BN', 'IR', 'TAXI']);

export type Progress = (done: number, total: number, label: string) => void;

export function startingSlots(rosterPositions: string[]): string[] {
  return rosterPositions.filter((p) => !NON_STARTING.has(p));
}

export function buildTeams(users: SleeperUser[], rosters: SleeperRoster[]): Team[] {
  const byId = new Map(users.map((u) => [u.user_id, u]));
  return rosters
    .map((r) => {
      const u = r.owner_id ? byId.get(r.owner_id) : undefined;
      const manager = u?.display_name ?? `Manager ${r.roster_id}`;
      return {
        rosterId: r.roster_id,
        ownerId: r.owner_id,
        manager,
        name: u?.metadata?.team_name?.trim() || manager,
        avatar: u?.avatar ?? null,
      };
    })
    .sort((a, b) => a.rosterId - b.rosterId);
}

/** Turn raw weekly matchup rows into TeamWeek rows with opponents resolved. */
export function normalizeMatchups(week: number, rows: SleeperMatchup[]): TeamWeek[] {
  const groups = new Map<number, SleeperMatchup[]>();
  for (const r of rows) if (r.matchup_id != null) groups.set(r.matchup_id, [...(groups.get(r.matchup_id) ?? []), r]);
  return rows.map((r) => {
    const g = r.matchup_id != null ? groups.get(r.matchup_id) : undefined;
    const opp = g && g.length === 2 ? g.find((x) => x.roster_id !== r.roster_id) : undefined;
    return {
      week,
      rosterId: r.roster_id,
      matchupId: r.matchup_id ?? null,
      points: r.points ?? 0,
      starters: r.starters ?? [],
      startersPoints: r.starters_points ?? [],
      players: r.players ?? [],
      playersPoints: r.players_points ?? {},
      opponent: opp?.roster_id ?? null,
      oppPoints: opp?.points ?? null,
    };
  });
}

/**
 * Sleeper lists some two-way players under a position this league can't start (a CB who is also a WR is "DB").
 * Where one of a player's fantasy positions fits the league's lineup, show that one instead. Returns a copy
 * only when something changes, so the shared cached dictionary is never modified.
 */
export function fitPositions(players: Record<string, PlayerInfo>, slots: string[]): Record<string, PlayerInfo> {
  const ok = leaguePositions(slots);
  if (!ok.size) return players;
  let out: Record<string, PlayerInfo> | null = null;
  for (const [id, p] of Object.entries(players)) {
    if (ok.has(p.pos)) continue;
    const pos = p.positions.find((x) => ok.has(x));
    if (!pos) continue;
    out ??= { ...players };
    out[id] = { ...p, pos };
  }
  return out ?? players;
}

export function normalizeTransactions(raw: SleeperTransaction[]): TxnN[] {
  return raw
    .map((t) => ({
      id: t.transaction_id,
      type: t.type,
      status: t.status,
      leg: t.leg,
      created: t.created,
      rosterIds: t.roster_ids ?? [],
      adds: t.adds ?? {},
      drops: t.drops ?? {},
      picks: t.draft_picks ?? [],
      faab: (t.waiver_budget ?? []).filter((b) => b.amount > 0).map((b) => ({ from: b.sender, to: b.receiver, amount: b.amount })),
      bid: t.settings?.waiver_bid ?? null,
    }))
    .sort((a, b) => a.created - b.created);
}

export function normalizePicks(
  raw: SleeperDraftPick[], draft: SleeperDraft | null, teams: Team[],
): DraftPickN[] {
  const byOwner = new Map(teams.filter((t) => t.ownerId).map((t) => [t.ownerId as string, t.rosterId]));
  return raw
    .map((p) => {
      const rosterId =
        p.roster_id ?? draft?.slot_to_roster_id?.[String(p.draft_slot)] ?? byOwner.get(p.picked_by) ?? -1;
      const amt = p.metadata?.amount != null ? Number(p.metadata.amount) : NaN;
      return {
        pickNo: p.pick_no,
        round: p.round,
        slot: p.draft_slot,
        rosterId,
        playerId: p.player_id,
        keeper: !!p.is_keeper,
        amount: Number.isFinite(amt) ? amt : null,
        label: [p.metadata?.first_name, p.metadata?.last_name].filter(Boolean).join(' '),
        pos: p.metadata?.position ?? '?',
      };
    })
    .sort((a, b) => a.pickNo - b.pickNo);
}

export async function loadSeason(
  leagueId: string,
  opts: { source?: Source; players?: Record<string, PlayerInfo>; onProgress?: Progress; isDemo?: boolean; lite?: boolean } = {},
): Promise<SeasonData> {
  const src: Source = opts.source ?? sleeper;
  const progress = opts.onProgress;
  progress?.(0, 1, 'Loading league');

  const league = await src.league(leagueId);
  if (!league) throw new Error(`No Sleeper league found for ID "${leagueId}".`);

  const total = 5 + MAX_WEEK * 2 + 2;
  let done = 0;
  const tick = (label: string) => progress?.(++done, total, label);

  const lite = !!opts.lite; // lite: scores, rosters and brackets only (used for past seasons in History)
  const playersP = opts.players ? Promise.resolve(opts.players) : lite ? Promise.resolve({}) : loadPlayerDictionary();
  const [users, rosters, draft, wb, lb] = await Promise.all([
    src.users(leagueId).then((v) => (tick('Managers'), v ?? [])),
    src.rosters(leagueId).then((v) => (tick('Rosters'), v ?? [])),
    league.draft_id && !lite ? src.draft(league.draft_id).then((v) => (tick('Draft'), v)) : Promise.resolve(null),
    src.winnersBracket(leagueId).then((v) => (tick('Playoff bracket'), v ?? [])),
    src.losersBracket(leagueId).then((v) => (tick('Consolation bracket'), v ?? [])),
  ]);
  const weeks = Array.from({ length: MAX_WEEK }, (_, i) => i + 1);
  const [rawMatchups, rawTxns, rawPicks, players] = await Promise.all([
    Promise.all(weeks.map((w) => src.matchups(leagueId, w).then((v) => (tick(`Week ${w} scores`), v ?? [])))),
    Promise.all(weeks.map((w) => (lite ? Promise.resolve([] as SleeperTransaction[]) : src.transactions(leagueId, w)).then((v) => (tick(`Week ${w} moves`), v ?? [])))),
    league.draft_id && !lite ? src.draftPicks(league.draft_id).then((v) => (tick('Draft picks'), v ?? [])) : Promise.resolve([]),
    playersP.then((v) => (tick('NFL players'), v)),
  ]);

  const teams = buildTeams(users, rosters);
  const playoffStart = league.settings.playoff_week_start || 15;
  const lastScoredSetting = league.settings.last_scored_leg;
  const matchups: TeamWeek[] = [];
  const byWeek = new Map<number, TeamWeek[]>();
  weeks.forEach((w, i) => {
    const rows = rawMatchups[i];
    const played = rows.some((r) => (r.points ?? 0) > 0);
    // Skip empty weeks and (for in-progress seasons) the week that is still being played.
    if (!played) return;
    if (league.status === 'in_season' && lastScoredSetting && w > lastScoredSetting) return;
    const tw = normalizeMatchups(w, rows);
    matchups.push(...tw);
    byWeek.set(w, tw);
  });
  const scored = [...byWeek.keys()].sort((a, b) => a - b);
  const regularWeeks = scored.filter((w) => w < playoffStart);
  const playoffWeeks = scored.filter((w) => w >= playoffStart);

  return {
    leagueId,
    name: league.name,
    season: league.season,
    status: league.status,
    isDemo: !!opts.isDemo,
    league,
    scoring: league.scoring_settings ?? {},
    rosterPositions: league.roster_positions ?? [],
    slots: startingSlots(league.roster_positions ?? []),
    teams,
    teamById: new Map(teams.map((t) => [t.rosterId, t])),
    playoffStart,
    regularWeeks,
    playoffWeeks,
    lastScored: scored.length ? scored[scored.length - 1] : 0,
    medianScoring: league.settings.league_average_match === 1,
    matchups,
    byWeek,
    rosters,
    transactions: normalizeTransactions(rawTxns.flat()),
    draft,
    picks: normalizePicks(rawPicks, draft, teams),
    players: fitPositions(players, startingSlots(league.roster_positions ?? [])),
    winnersBracket: wb,
    losersBracket: lb,
  };
}

