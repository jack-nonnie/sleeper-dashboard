import type { DraftPickN, SeasonData, Source, TxnN } from '../data/model';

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

/** Sleeper league type 2 = dynasty: rosters carry over from season to season. */
export const isDynasty = (d: Pick<SeasonData, 'league'>) => d.league.settings.type === 2;

/**
 * How players already on a roster at the start of this season got there, traced through earlier seasons
 * of a dynasty league. `latest` maps "rosterId:playerId" to that roster's most recent way of acquiring him.
 */
export interface PriorOrigins {
  /** Number of earlier seasons that were read. 0 means this is the league's first season. */
  seasons: number;
  latest: Map<string, Source>;
}

type Season = { picks: DraftPickN[]; transactions: TxnN[] };

/** Every way a roster acquired a player in one season, in order (draft first, then completed moves). */
function seasonEvents(s: Season, draftSource: Source) {
  const out: { rosterId: number; playerId: string; e: AddEvent }[] = [];
  let order = 0;
  for (const p of s.picks) out.push({ rosterId: p.rosterId, playerId: p.playerId, e: { source: p.keeper ? 'keeper' : draftSource, leg: 0, order: order++ } });
  for (const t of s.transactions) {
    if (t.status !== 'complete') continue;
    const source = TYPE_TO_SOURCE[t.type] ?? 'free_agent';
    for (const [pid, rid] of Object.entries(t.adds)) out.push({ rosterId: rid, playerId: pid, e: { source, leg: t.leg, order: order++ } });
  }
  return out;
}

/**
 * Folds earlier seasons (oldest first) into one lookup. The league's very first draft is the initial (startup)
 * draft; every later one is a rookie draft.
 */
export function traceOrigins(seasons: Season[]): PriorOrigins {
  const latest = new Map<string, Source>();
  seasons.forEach((s, i) => {
    const kind: Source = i === 0 ? 'initial_draft' : 'rookie_draft';
    for (const { rosterId, playerId, e } of seasonEvents(s, kind).sort((x, y) => x.e.leg - y.e.leg || x.e.order - y.e.order)) latest.set(`${rosterId}:${playerId}`, e.source);
  });
  return { seasons: seasons.length, latest };
}

/**
 * Builds a lookup "how did roster R get player P as of week W?" from the draft + completed transactions.
 * In a dynasty league, players who were already on the roster before this season are traced back through
 * `prior` (earlier seasons) to the add that put them there.
 */
export function buildAcquisitionIndex(d: SeasonData, prior?: PriorOrigins | null) {
  const events = new Map<string, AddEvent[]>();
  // A dynasty draft is the initial draft only in the league's first season; until history is known, call it a draft.
  const draftSource: Source = !isDynasty(d) || !prior ? 'draft' : prior.seasons > 0 ? 'rookie_draft' : 'initial_draft';
  for (const { rosterId, playerId, e } of seasonEvents(d, draftSource)) {
    const k = `${rosterId}:${playerId}`;
    const arr = events.get(k);
    if (arr) arr.push(e);
    else events.set(k, [e]);
  }
  return {
    sourceAt(rosterId: number, playerId: string, week: number): Source {
      const k = `${rosterId}:${playerId}`;
      let best: AddEvent | null = null;
      for (const e of events.get(k) ?? []) if (e.leg <= week && (!best || e.leg > best.leg || (e.leg === best.leg && e.order > best.order))) best = e;
      // No add this season at or before that week: he was already on the roster, so look at earlier seasons.
      return best?.source ?? prior?.latest.get(k) ?? 'carried';
    },
  };
}

export interface StartRow {
  week: number;
  rosterId: number;
  playerId: string;
  points: number;
  source: Source;
  /** The lineup slot he started in. */
  slot: string;
}

export function startRows(d: SeasonData, weeks: number[], prior?: PriorOrigins | null): StartRow[] {
  const idx = buildAcquisitionIndex(d, prior);
  const rows: StartRow[] = [];
  for (const w of weeks) {
    for (const tw of d.byWeek.get(w) ?? []) {
      tw.starters.forEach((pid, i) => {
        if (!pid || pid === '0') return;
        rows.push({
          week: w, rosterId: tw.rosterId, playerId: pid,
          points: tw.startersPoints[i] ?? tw.playersPoints[pid] ?? 0,
          source: idx.sourceAt(tw.rosterId, pid, w),
          slot: d.slots[i] ?? '',
        });
      });
    }
  }
  return rows;
}

export const SOURCES: Source[] = ['initial_draft', 'rookie_draft', 'draft', 'keeper', 'waiver', 'free_agent', 'trade', 'commissioner', 'carried'];

export interface SourceSplit {
  rosterId: number;
  points: Record<Source, number>;
  starts: Record<Source, number>;
  totalPoints: number;
  totalStarts: number;
}

const zero = (): Record<Source, number> => ({ draft: 0, initial_draft: 0, rookie_draft: 0, keeper: 0, waiver: 0, free_agent: 0, trade: 0, commissioner: 0, carried: 0 });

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
