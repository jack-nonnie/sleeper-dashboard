import type { SeasonData, StatPoints } from '../data/model';

export interface PlayerTotals {
  id: string;
  points: number;
  weeks: number; // weeks he was on some roster in this league
  ppg: number;
}

/** Points every player scored while rostered in this league (bench and starters). */
export function playerTotals(d: SeasonData, weeks: number[], statPoints?: StatPoints): Map<string, PlayerTotals> {
  const m = new Map<string, PlayerTotals>();
  for (const w of weeks) {
    for (const tw of d.byWeek.get(w) ?? []) {
      for (const [id, pts] of Object.entries(tw.playersPoints)) {
        const t = m.get(id) ?? { id, points: 0, weeks: 0, ppg: 0 };
        t.points += pts;
        t.weeks += 1;
        m.set(id, t);
      }
    }
  }
  if (statPoints) {
    // Full-season stat lines also count weeks a player sat unrostered.
    for (const [id, pts] of statPoints) {
      const t = m.get(id) ?? { id, points: 0, weeks: 0, ppg: 0 };
      t.points = Math.max(t.points, pts);
      m.set(id, t);
    }
  }
  for (const t of m.values()) t.ppg = t.weeks ? t.points / t.weeks : 0;
  return m;
}
