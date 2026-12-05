import { playerOf, type Projections, type SeasonData } from '../data/model';
import { optimalLineup } from './lineup';
import { sum } from './util';

export interface ProjectionRow {
  week: number;
  rosterId: number;
  playerId: string;
  started: boolean;
  projected: number;
  actual: number;
}

export function projectionRows(d: SeasonData, proj: Projections, weeks: number[]): ProjectionRow[] {
  const rows: ProjectionRow[] = [];
  for (const w of weeks) {
    const pw = proj.get(w);
    if (!pw) continue;
    for (const tw of d.byWeek.get(w) ?? []) {
      const started = new Set(tw.starters);
      for (const pid of tw.players) {
        const p = pw.get(pid);
        if (p == null) continue;
        rows.push({ week: w, rosterId: tw.rosterId, playerId: pid, started: started.has(pid), projected: p, actual: tw.playersPoints[pid] ?? 0 });
      }
    }
  }
  return rows;
}

export interface PlayerProjection {
  id: string;
  /** Starts with a projection. */
  n: number;
  actual: number;
  projected: number;
  diff: number;
  /** Starts where he scored more than 150% of his projection. */
  over150: number;
  /** Starts where he scored less than 50% of his projection. */
  under50: number;
}

/**
 * Per-player projection results over started weeks only. Boom/bust counts need a positive projection to
 * compare with, and are strict (more than 150%, less than 50%). Players need `minStarts` starts to be listed.
 */
export function playerProjections(rows: ProjectionRow[], teamId: number | 'all' = 'all', minStarts = 3): PlayerProjection[] {
  const m = new Map<string, PlayerProjection>();
  for (const r of rows) {
    if (!r.started || (teamId !== 'all' && r.rosterId !== teamId)) continue;
    const x = m.get(r.playerId) ?? { id: r.playerId, n: 0, actual: 0, projected: 0, diff: 0, over150: 0, under50: 0 };
    x.n++; x.actual += r.actual; x.projected += r.projected; x.diff = x.actual - x.projected;
    if (r.projected > 0) {
      if (r.actual > r.projected * 1.5) x.over150++;
      if (r.actual < r.projected * 0.5) x.under50++;
    }
    m.set(r.playerId, x);
  }
  return [...m.values()].filter((x) => x.n >= minStarts);
}

export interface TeamProjection {
  rosterId: number;
  projectedStarters: number; // sum of projections for the lineup actually started
  actualStarters: number;
  overUnder: number;
  /** Weeks where a bench player was projected higher than the starter at his position, but the starter was started anyway. */
  againstProjection: number;
  /** Lineup built by projections (what a "follow the projections" manager would have started) scored vs actual. */
  projLineupActual: number;
  actual: number;
}

export function teamProjections(d: SeasonData, rows: ProjectionRow[], weeks: number[]): TeamProjection[] {
  return d.teams.map((t) => {
    const mine = rows.filter((r) => r.rosterId === t.rosterId);
    const started = mine.filter((r) => r.started);
    let against = 0, projLineupActual = 0, actual = 0;
    for (const w of weeks) {
      const tw = d.byWeek.get(w)?.find((r) => r.rosterId === t.rosterId);
      const wr = mine.filter((r) => r.week === w);
      if (!tw || !wr.length) continue;
      const byId = new Map(wr.map((r) => [r.playerId, r]));
      // "Follow the projections" lineup: optimal assignment using projected points, scored with actual points.
      const opt = optimalLineup(d.slots, wr.map((r) => ({ id: r.playerId, points: r.projected, positions: playerOf(d, r.playerId).positions })));
      projLineupActual += sum(opt.assignment.map((id) => (id ? byId.get(id)?.actual ?? 0 : 0)));
      actual += tw.points;
      const projSet = new Set(opt.assignment.filter((x): x is string => !!x));
      against += wr.filter((r) => r.started && !projSet.has(r.playerId)).length;
    }
    return {
      rosterId: t.rosterId,
      projectedStarters: sum(started.map((r) => r.projected)),
      actualStarters: sum(started.map((r) => r.actual)),
      overUnder: sum(started.map((r) => r.actual - r.projected)),
      againstProjection: against, projLineupActual, actual,
    };
  });
}
