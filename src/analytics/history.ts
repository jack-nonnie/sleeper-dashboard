import { loadSeason, type Source } from '../data/loadSeason';
import { sleeper } from '../api/sleeper';
import type { SeasonData } from '../data/model';
import { computeStandings, sortStandings } from './standings';

export interface HistorySeason {
  data: SeasonData;
  champion: number | null;
  runnerUp: number | null;
  third: number | null;
  playoffTeams: Set<number>;
  /** final regular-season order: rosterId -> rank */
  rank: Map<number, number>;
}

export async function loadHistory(
  leagueId: string, source: Source = sleeper, max = 12, onProgress?: (n: number, season: string) => void,
): Promise<HistorySeason[]> {
  const out: HistorySeason[] = [];
  let id: string | null = leagueId;
  while (id && out.length < max) {
    const league: Awaited<ReturnType<Source['league']>> = await source.league(id);
    if (!league) break;
    const d = await loadSeason(id, { source, lite: true });
    out.push(summarizeSeason(d));
    onProgress?.(out.length, d.season);
    id = league.previous_league_id && league.previous_league_id !== '0' ? league.previous_league_id : null;
  }
  return out.sort((a, b) => Number(a.data.season) - Number(b.data.season));
}

export function summarizeSeason(d: SeasonData): HistorySeason {
  const final = d.winnersBracket.filter((m) => m.p === 1).pop();
  const third = d.winnersBracket.filter((m) => m.p === 3).pop();
  const playoffTeams = new Set<number>();
  for (const m of d.winnersBracket) for (const t of [m.t1, m.t2]) if (typeof t === 'number') playoffTeams.add(t);
  const st = sortStandings(computeStandings(d, d.regularWeeks));
  return {
    data: d,
    champion: final?.w ?? null,
    runnerUp: final?.l ?? null,
    third: third?.w ?? null,
    playoffTeams,
    rank: new Map(st.map((s, i) => [s.rosterId, i + 1])),
  };
}

export interface OwnerRecord {
  ownerId: string;
  name: string;
  seasons: number;
  w: number; l: number; t: number;
  pf: number; pa: number;
  titles: number;
  runnerUps: number;
  playoffs: number;
  bestRank: number;
  /** season -> regular-season rank */
  ranks: Record<string, number>;
}

export function ownerRecords(seasons: HistorySeason[]): OwnerRecord[] {
  const m = new Map<string, OwnerRecord>();
  for (const s of seasons) {
    const standings = computeStandings(s.data, s.data.regularWeeks);
    for (const st of standings) {
      const team = s.data.teamById.get(st.rosterId);
      const key = team?.ownerId ?? `roster-${st.rosterId}`;
      const rec = m.get(key) ?? { ownerId: key, name: team?.manager ?? key, seasons: 0, w: 0, l: 0, t: 0, pf: 0, pa: 0, titles: 0, runnerUps: 0, playoffs: 0, bestRank: 99, ranks: {} };
      rec.name = team?.manager ?? rec.name;
      rec.seasons++;
      rec.w += st.w; rec.l += st.l; rec.t += st.t; rec.pf += st.pf; rec.pa += st.pa;
      if (s.champion === st.rosterId) rec.titles++;
      if (s.runnerUp === st.rosterId) rec.runnerUps++;
      if (s.playoffTeams.has(st.rosterId)) rec.playoffs++;
      const rank = s.rank.get(st.rosterId) ?? 99;
      rec.bestRank = Math.min(rec.bestRank, rank);
      rec.ranks[s.data.season] = rank;
      m.set(key, rec);
    }
  }
  return [...m.values()].sort((a, b) => b.titles - a.titles || b.w - a.w);
}

/** All-time head-to-head: wins[a][b] = games `a` won against `b`. Uses every scored week. */
export function headToHead(seasons: HistorySeason[], owners: OwnerRecord[]) {
  const ids = owners.map((o) => o.ownerId);
  const wins = ids.map(() => ids.map(() => 0));
  for (const s of seasons) {
    const key = (rid: number) => s.data.teamById.get(rid)?.ownerId ?? `roster-${rid}`;
    for (const rows of s.data.byWeek.values()) {
      for (const r of rows) {
        if (r.opponent == null || r.oppPoints == null || r.points <= r.oppPoints) continue;
        const a = ids.indexOf(key(r.rosterId));
        const b = ids.indexOf(key(r.opponent));
        if (a >= 0 && b >= 0) wins[a][b]++;
      }
    }
  }
  return { ids, wins };
}
