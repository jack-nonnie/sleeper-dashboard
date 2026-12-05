import { playerOf, type SeasonData, type TeamWeek } from '../data/model';
import { optimalLineup, type Candidate } from './lineup';
import { sum } from './util';

/** A bench player who outscored a same-position starter in the same week. */
export interface Swap {
  week: number;
  rosterId: number;
  pos: string;
  startedId: string;
  startedPts: number;
  benchedId: string;
  benchedPts: number;
  diff: number;
}

export interface LineupRow {
  week: number;
  rosterId: number;
  opponent: number | null;
  actual: number;
  optimal: number;
  efficiency: number;
  benchPoints: number;
  emptySlots: number;
  zeroStarters: number;
  optimalStarters: string[];
  swaps: Swap[];
  swapCost: number;
}

export function candidatesFor(d: SeasonData, tw: TeamWeek): Candidate[] {
  return tw.players
    .filter((id) => id && id !== '0')
    .map((id) => ({ id, points: tw.playersPoints[id] ?? 0, positions: playerOf(d, id).positions }));
}

/** Pair each bench player with a lower-scoring starter of the same position (no reuse). */
export function findSwaps(d: SeasonData, tw: TeamWeek): Swap[] {
  const starters = tw.starters.filter((id) => id && id !== '0');
  const startSet = new Set(starters);
  const bench = tw.players.filter((id) => id && id !== '0' && !startSet.has(id));
  const pts = (id: string) => tw.playersPoints[id] ?? 0;
  const swaps: Swap[] = [];
  const positions = new Set(starters.map((id) => playerOf(d, id).pos));
  for (const pos of positions) {
    const ss = starters.filter((id) => playerOf(d, id).pos === pos).sort((a, b) => pts(a) - pts(b));
    const bb = bench.filter((id) => playerOf(d, id).pos === pos).sort((a, b) => pts(b) - pts(a));
    for (let i = 0; i < Math.min(ss.length, bb.length); i++) {
      if (pts(bb[i]) <= pts(ss[i])) break;
      swaps.push({
        week: tw.week, rosterId: tw.rosterId, pos,
        startedId: ss[i], startedPts: pts(ss[i]),
        benchedId: bb[i], benchedPts: pts(bb[i]),
        diff: pts(bb[i]) - pts(ss[i]),
      });
    }
  }
  return swaps;
}

export function analyzeLineups(d: SeasonData, weeks: number[]): LineupRow[] {
  const rows: LineupRow[] = [];
  for (const w of weeks) {
    for (const tw of d.byWeek.get(w) ?? []) {
      const opt = optimalLineup(d.slots, candidatesFor(d, tw));
      const startSet = new Set(tw.starters);
      const bench = tw.players.filter((id) => !startSet.has(id));
      const swaps = findSwaps(d, tw);
      const actual = tw.points;
      rows.push({
        week: w,
        rosterId: tw.rosterId,
        opponent: tw.opponent,
        actual,
        optimal: Math.max(opt.total, actual),
        efficiency: opt.total > 0 ? Math.min(1, actual / opt.total) : 1,
        benchPoints: sum(bench.map((id) => tw.playersPoints[id] ?? 0)),
        emptySlots: tw.starters.filter((id) => !id || id === '0').length,
        zeroStarters: tw.starters.filter((id, i) => id && id !== '0' && (tw.startersPoints[i] ?? 0) === 0).length,
        optimalStarters: opt.assignment.filter((x): x is string => !!x),
        swaps,
        swapCost: sum(swaps.map((s) => s.diff)),
      });
    }
  }
  return rows;
}

export interface TeamLineupSummary {
  rosterId: number;
  actual: number;
  optimal: number;
  efficiency: number;
  left: number;
  benchPoints: number;
  emptySlots: number;
  zeroStarters: number;
  badStarts: number;
  swapCost: number;
  /** Record using actual lineup vs. opponent's actual score. */
  actualW: number; actualL: number; actualT: number;
  /** Record if this team had started its perfect roster vs the opponent's actual score. */
  perfectW: number; perfectL: number; perfectT: number;
  /** Both sides perfect. */
  bothW: number; bothL: number; bothT: number;
  /** Games the perfect lineup would have flipped to wins. */
  flips: number;
}

export function summarizeLineups(rows: LineupRow[], teamIds: number[]): TeamLineupSummary[] {
  const byKey = new Map(rows.map((r) => [`${r.week}:${r.rosterId}`, r]));
  return teamIds.map((id) => {
    const mine = rows.filter((r) => r.rosterId === id);
    const s: TeamLineupSummary = {
      rosterId: id, actual: 0, optimal: 0, efficiency: 0, left: 0, benchPoints: 0, emptySlots: 0,
      zeroStarters: 0, badStarts: 0, swapCost: 0,
      actualW: 0, actualL: 0, actualT: 0, perfectW: 0, perfectL: 0, perfectT: 0, bothW: 0, bothL: 0, bothT: 0, flips: 0,
    };
    for (const r of mine) {
      s.actual += r.actual;
      s.optimal += r.optimal;
      s.benchPoints += r.benchPoints;
      s.emptySlots += r.emptySlots;
      s.zeroStarters += r.zeroStarters;
      s.badStarts += r.swaps.length;
      s.swapCost += r.swapCost;
      const opp = r.opponent != null ? byKey.get(`${r.week}:${r.opponent}`) : undefined;
      if (!opp) continue;
      const tally = (a: number, b: number, k: 'actual' | 'perfect' | 'both') => {
        const key = a > b ? 'W' : a < b ? 'L' : 'T';
        (s as unknown as Record<string, number>)[`${k}${key}`]++;
      };
      tally(r.actual, opp.actual, 'actual');
      tally(r.optimal, opp.actual, 'perfect');
      tally(r.optimal, opp.optimal, 'both');
      if (r.actual <= opp.actual && r.optimal > opp.actual) s.flips++;
    }
    s.left = s.optimal - s.actual;
    s.efficiency = s.optimal > 0 ? s.actual / s.optimal : 0;
    return s;
  });
}

/** Players most often benched while outscoring a starter, and starters who cost the most points. */
export function swapLeaders(swaps: Swap[]) {
  const benched = new Map<string, { id: string; count: number; points: number }>();
  const started = new Map<string, { id: string; count: number; points: number }>();
  for (const s of swaps) {
    const b = benched.get(s.benchedId) ?? { id: s.benchedId, count: 0, points: 0 };
    b.count++; b.points += s.diff; benched.set(s.benchedId, b);
    const t = started.get(s.startedId) ?? { id: s.startedId, count: 0, points: 0 };
    t.count++; t.points += s.diff; started.set(s.startedId, t);
  }
  const top = (m: Map<string, { id: string; count: number; points: number }>) =>
    [...m.values()].sort((a, b) => b.points - a.points);
  return { benched: top(benched), started: top(started) };
}
