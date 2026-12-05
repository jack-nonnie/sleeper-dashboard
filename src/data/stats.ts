import { sleeper } from '../api/sleeper';
import type { Projections, SeasonData, StatPoints } from './model';

/**
 * Sleeper's weekly stats/projections endpoints are undocumented. Shapes seen in the wild:
 *   [{ player_id, stats: { pts_ppr, rec, rec_yd, ... } }, ...]  or  { "<player_id>": { stats: {...} } }
 * We read both defensively and score raw stat lines with the league's own scoring settings.
 */
type StatLine = Record<string, number>;

function toEntries(raw: unknown): [string, StatLine][] {
  const out: [string, StatLine][] = [];
  const read = (id: unknown, v: unknown) => {
    if (typeof id !== 'string' && typeof id !== 'number') return;
    const o = v as { stats?: StatLine } | undefined;
    const stats = o?.stats ?? (v as StatLine);
    if (stats && typeof stats === 'object') out.push([String(id), stats]);
  };
  if (Array.isArray(raw)) for (const row of raw) read((row as { player_id?: string }).player_id, row);
  else if (raw && typeof raw === 'object') for (const [id, v] of Object.entries(raw)) read(id, v);
  return out;
}

/** Score a raw stat line with league settings; fall back to Sleeper's precomputed pts_* fields. */
export function scoreStats(stats: StatLine, scoring: Record<string, number>): number | null {
  let total = 0;
  let matched = 0;
  for (const [k, w] of Object.entries(scoring)) {
    const v = stats[k];
    if (typeof v === 'number') {
      total += v * w;
      matched++;
    }
  }
  if (matched > 0) return total;
  const rec = scoring.rec ?? 0;
  const pre = rec >= 1 ? stats.pts_ppr : rec >= 0.5 ? stats.pts_half_ppr : stats.pts_std;
  return typeof pre === 'number' ? pre : null;
}

export async function loadProjections(d: SeasonData, weeks: number[]): Promise<Projections | null> {
  const proj: Projections = new Map();
  await Promise.all(weeks.map(async (w) => {
    try {
      const raw = await sleeper.weekProjections(d.season, w);
      const m = new Map<string, number>();
      for (const [id, stats] of toEntries(raw)) {
        const pts = scoreStats(stats, d.scoring);
        if (pts != null) m.set(id, pts);
      }
      if (m.size) proj.set(w, m);
    } catch { /* endpoint is unofficial: skip silently */ }
  }));
  return proj.size ? proj : null;
}

export async function loadStatPoints(d: SeasonData, weeks: number[]): Promise<StatPoints | null> {
  const total: StatPoints = new Map();
  let ok = 0;
  await Promise.all(weeks.map(async (w) => {
    try {
      const raw = await sleeper.weekStats(d.season, w);
      const entries = toEntries(raw);
      if (!entries.length) return;
      ok++;
      for (const [id, stats] of entries) {
        const pts = scoreStats(stats, d.scoring);
        if (pts != null) total.set(id, (total.get(id) ?? 0) + pts);
      }
    } catch { /* unofficial endpoint */ }
  }));
  return ok ? total : null;
}
