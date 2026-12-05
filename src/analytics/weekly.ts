import type { SeasonData } from '../data/model';
import type { LineupRow } from './lineups';

export interface WeekAwards {
  week: number;
  top: { rosterId: number; pts: number };
  low: { rosterId: number; pts: number };
  blowout: { winner: number; loser: number; margin: number } | null;
  closest: { winner: number; loser: number; margin: number } | null;
  bench: { rosterId: number; pts: number };
  manager: { rosterId: number; efficiency: number; actual: number } | null;
}

export function weeklyAwards(d: SeasonData, weeks: number[], lineups: LineupRow[]): WeekAwards[] {
  return weeks.flatMap((week) => {
    const rows = d.byWeek.get(week) ?? [];
    if (!rows.length) return [];
    const byPts = [...rows].sort((a, b) => b.points - a.points);
    const seen = new Set<number>();
    const games = rows.flatMap((r) => {
      if (r.opponent == null || r.oppPoints == null || seen.has(r.rosterId) || seen.has(r.opponent)) return [];
      seen.add(r.rosterId); seen.add(r.opponent);
      const win = r.points >= r.oppPoints;
      return [{ winner: win ? r.rosterId : r.opponent, loser: win ? r.opponent : r.rosterId, margin: Math.abs(r.points - r.oppPoints) }];
    });
    const lw = lineups.filter((l) => l.week === week);
    const bench = [...lw].sort((a, b) => b.benchPoints - a.benchPoints)[0];
    const mgr = [...lw].filter((l) => l.optimal > 0).sort((a, b) => b.efficiency - a.efficiency || b.actual - a.actual)[0];
    return [{
      week,
      top: { rosterId: byPts[0].rosterId, pts: byPts[0].points },
      low: { rosterId: byPts[byPts.length - 1].rosterId, pts: byPts[byPts.length - 1].points },
      blowout: games.length ? [...games].sort((a, b) => b.margin - a.margin)[0] : null,
      closest: games.length ? [...games].sort((a, b) => a.margin - b.margin)[0] : null,
      bench: bench ? { rosterId: bench.rosterId, pts: bench.benchPoints } : { rosterId: byPts[0].rosterId, pts: 0 },
      manager: mgr ? { rosterId: mgr.rosterId, efficiency: mgr.efficiency, actual: mgr.actual } : null,
    }];
  });
}

/** Rank by cumulative record (then PF) after each week — for the bump chart. */
export function rankByWeek(d: SeasonData, weeks: number[]): { rosterId: number; ranks: number[] }[] {
  const acc = new Map<number, { w: number; pf: number }>(d.teams.map((t) => [t.rosterId, { w: 0, pf: 0 }]));
  const ranks = new Map<number, number[]>(d.teams.map((t) => [t.rosterId, []]));
  for (const week of weeks) {
    for (const r of d.byWeek.get(week) ?? []) {
      const a = acc.get(r.rosterId);
      if (!a) continue;
      a.pf += r.points;
      if (r.oppPoints != null) a.w += r.points > r.oppPoints ? 1 : r.points === r.oppPoints ? 0.5 : 0;
    }
    const order = [...acc.entries()].sort((x, y) => y[1].w - x[1].w || y[1].pf - x[1].pf);
    order.forEach(([id], i) => ranks.get(id)?.push(i + 1));
  }
  return d.teams.map((t) => ({ rosterId: t.rosterId, ranks: ranks.get(t.rosterId) ?? [] }));
}
