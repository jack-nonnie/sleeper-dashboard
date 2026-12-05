import type { SeasonData, Source } from '../data/model';

interface AddEvent {
  source: Source;
  leg: number;
  order: number;
}

const TYPE_TO_SOURCE: Record<string, Source> = {
  trade: 'trade',
  waiver: 'waiver',
  free_agent: 'free_agent',
  commissioner: 'commissioner',
};

/** Builds a lookup "how did roster R get player P as of week W?" from the draft + completed transactions. */
export function buildAcquisitionIndex(d: SeasonData) {
  const events = new Map<string, AddEvent[]>();
  const push = (rid: number, pid: string, e: AddEvent) => {
    const k = `${rid}:${pid}`;
    const arr = events.get(k);
    if (arr) arr.push(e);
    else events.set(k, [e]);
  };
  let order = 0;
  for (const p of d.picks) push(p.rosterId, p.playerId, { source: p.keeper ? 'keeper' : 'draft', leg: 0, order: order++ });
  for (const t of d.transactions) {
    if (t.status !== 'complete') continue;
    const source = TYPE_TO_SOURCE[t.type] ?? 'free_agent';
    for (const [pid, rid] of Object.entries(t.adds)) push(rid, pid, { source, leg: t.leg, order: order++ });
  }
  return {
    sourceAt(rosterId: number, playerId: string, week: number): Source {
      const evs = events.get(`${rosterId}:${playerId}`);
      if (!evs?.length) return 'carried';
      let best: AddEvent | null = null;
      for (const e of evs) if (e.leg <= week && (!best || e.leg > best.leg || (e.leg === best.leg && e.order > best.order))) best = e;
      return (best ?? evs[0]).source;
    },
  };
}

export interface StartRow {
  week: number;
  rosterId: number;
  playerId: string;
  points: number;
  source: Source;
}

export function startRows(d: SeasonData, weeks: number[]): StartRow[] {
  const idx = buildAcquisitionIndex(d);
  const rows: StartRow[] = [];
  for (const w of weeks) {
    for (const tw of d.byWeek.get(w) ?? []) {
      tw.starters.forEach((pid, i) => {
        if (!pid || pid === '0') return;
        rows.push({
          week: w, rosterId: tw.rosterId, playerId: pid,
          points: tw.startersPoints[i] ?? tw.playersPoints[pid] ?? 0,
          source: idx.sourceAt(tw.rosterId, pid, w),
        });
      });
    }
  }
  return rows;
}

export const SOURCES: Source[] = ['draft', 'keeper', 'waiver', 'free_agent', 'trade', 'commissioner', 'carried'];

export interface SourceSplit {
  rosterId: number;
  points: Record<Source, number>;
  starts: Record<Source, number>;
  totalPoints: number;
  totalStarts: number;
}

const zero = (): Record<Source, number> => ({ draft: 0, keeper: 0, waiver: 0, free_agent: 0, trade: 0, commissioner: 0, carried: 0 });

export function sourceSplits(d: SeasonData, rows: StartRow[]): SourceSplit[] {
  const by = new Map<number, SourceSplit>(
    d.teams.map((t) => [t.rosterId, { rosterId: t.rosterId, points: zero(), starts: zero(), totalPoints: 0, totalStarts: 0 }]),
  );
  for (const r of rows) {
    const s = by.get(r.rosterId);
    if (!s) continue;
    s.points[r.source] += r.points;
    s.starts[r.source] += 1;
    s.totalPoints += r.points;
    s.totalStarts += 1;
  }
  return [...by.values()];
}

export interface PlayerContribution {
  rosterId: number;
  playerId: string;
  source: Source;
  points: number;
  starts: number;
}

/** Started points per (team, player), tagged with how that team acquired him. */
export function contributions(rows: StartRow[]): PlayerContribution[] {
  const m = new Map<string, PlayerContribution>();
  for (const r of rows) {
    const k = `${r.rosterId}:${r.playerId}`;
    const c = m.get(k) ?? { rosterId: r.rosterId, playerId: r.playerId, source: r.source, points: 0, starts: 0 };
    c.points += r.points;
    c.starts += 1;
    c.source = r.source; // most recent
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) => b.points - a.points);
}
