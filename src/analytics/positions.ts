import { playerOf, type SeasonData } from '../data/model';
import { slotPos } from './lineup';
import type { StartRow } from './acquisition';
import { mean, sum } from './util';

/** Started points by position for every team. */
export function positionPoints(d: SeasonData, rows: StartRow[]) {
  const posOf = (r: StartRow) => slotPos(r.slot, playerOf(d, r.playerId));
  const positions = [...new Set(rows.map(posOf))];
  const order = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'];
  positions.sort((a, b) => (order.indexOf(a) + 100) % 100 - (order.indexOf(b) + 100) % 100);
  const byTeam = new Map<number, Record<string, number>>(d.teams.map((t) => [t.rosterId, {}]));
  for (const r of rows) {
    const pos = posOf(r);
    const m = byTeam.get(r.rosterId);
    if (m) m[pos] = (m[pos] ?? 0) + r.points;
  }
  const leagueAvg: Record<string, number> = {};
  for (const pos of positions) leagueAvg[pos] = mean([...byTeam.values()].map((m) => m[pos] ?? 0));
  return { positions, byTeam, leagueAvg };
}

/** Share of each team's started points that came from each NFL team's players. */
export function nflExposure(d: SeasonData, rows: StartRow[]) {
  const per = new Map<number, Map<string, number>>(d.teams.map((t) => [t.rosterId, new Map()]));
  for (const r of rows) {
    const nfl = playerOf(d, r.playerId).team;
    const m = per.get(r.rosterId);
    if (m) m.set(nfl, (m.get(nfl) ?? 0) + r.points);
  }
  return d.teams.map((t) => {
    const m = per.get(t.rosterId)!;
    const total = sum([...m.values()]);
    const top = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([nfl, pts]) => ({ nfl, pts, share: total ? pts / total : 0 }));
    return { rosterId: t.rosterId, total, top, distinct: m.size };
  });
}

export interface StackStat {
  rosterId: number;
  weeks: number;
  points: number; // QB + stacked pass catchers
  avgBonus: number; // avg points of the stacked pass catchers
  examples: { week: number; qb: string; mate: string; pts: number }[];
}

/** QB + WR/TE from the same NFL team started in the same week. */
export function qbStacks(d: SeasonData, weeks: number[]): StackStat[] {
  return d.teams.map((t) => {
    let count = 0, points = 0, mates = 0;
    const examples: StackStat['examples'] = [];
    for (const w of weeks) {
      const tw = d.byWeek.get(w)?.find((r) => r.rosterId === t.rosterId);
      if (!tw) continue;
      const st = tw.starters.map((id, i) => ({ id, pts: tw.startersPoints[i] ?? 0, pos: slotPos(d.slots[i], playerOf(d, id)) })).filter((s) => s.id && s.id !== '0');
      const qbs = st.filter((s) => s.pos === 'QB');
      for (const qb of qbs) {
        const team = playerOf(d, qb.id).team;
        const catchers = st.filter((s) => ['WR', 'TE'].includes(s.pos) && playerOf(d, s.id).team === team);
        if (!catchers.length) continue;
        count++;
        points += qb.pts + catchers.reduce((a, c) => a + c.pts, 0);
        mates += catchers.reduce((a, c) => a + c.pts, 0);
        examples.push({ week: w, qb: qb.id, mate: catchers[0].id, pts: qb.pts + catchers[0].pts });
      }
    }
    return { rosterId: t.rosterId, weeks: count, points, avgBonus: count ? mates / count : 0, examples };
  });
}

export interface Nemesis {
  rosterId: number;
  playerId: string;
  points: number;
  games: number;
  best: number;
}

/** For each team, the opposing starter who scored the most against them. */
export function nemeses(d: SeasonData, weeks: number[]): Nemesis[] {
  const out: Nemesis[] = [];
  for (const t of d.teams) {
    const m = new Map<string, Nemesis>();
    for (const w of weeks) {
      const mine = d.byWeek.get(w)?.find((r) => r.rosterId === t.rosterId);
      if (!mine?.opponent) continue;
      const opp = d.byWeek.get(w)?.find((r) => r.rosterId === mine.opponent);
      if (!opp) continue;
      opp.starters.forEach((id, i) => {
        if (!id || id === '0') return;
        const pts = opp.startersPoints[i] ?? 0;
        const n = m.get(id) ?? { rosterId: t.rosterId, playerId: id, points: 0, games: 0, best: 0 };
        n.points += pts; n.games++; n.best = Math.max(n.best, pts);
        m.set(id, n);
      });
    }
    const top = [...m.values()].sort((a, b) => b.points - a.points)[0];
    if (top) out.push(top);
  }
  return out;
}
