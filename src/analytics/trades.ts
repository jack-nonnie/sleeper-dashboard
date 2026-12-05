import type { SeasonData, TxnN } from '../data/model';
import type { WeekDecision } from './lineups';
import { sum } from './util';

export interface PlayerTradeStat {
  playerId: string;
  from: number | null;
  to: number;
  ppgBefore: number | null;
  ppgAfter: number | null;
  weeksAfter: number;
  pointsAfter: number;
  startedPoints: number;
  starts: number;
  /** Starts (after the trade) where he was also in that team's perfect lineup. */
  correctStarts: number;
  /** Starts where he was not in that team's perfect lineup. */
  wrongStarts: number;
  /** Benched weeks (after the trade) where he was in that team's perfect lineup. */
  incorrectBenches: number;
}

export interface TradeSide {
  rosterId: number;
  received: PlayerTradeStat[];
  sentIds: string[];
  picksIn: string[];
  picksOut: string[];
  gain: number; // started points produced for this team by players it received
  gaveUp: number; // started points produced for other teams by players it sent
  /** FAAB dollars this side received / sent in the trade. */
  faabIn: number;
  faabOut: number;
  /** Estimated started-point value of (faabIn - faabOut); 0 when FAAB can't be valued. */
  faabValue: number;
  /** gain - gaveUp: what the players alone did. */
  playersNet: number;
  /** playersNet + faabValue. Only meaningful when the trade is graded. */
  net: number;
  /** A-F, or '–' when the trade can't be graded fairly. */
  grade: string;
}

/**
 * How much of a trade can be measured:
 * - players: only players moved, so started points tell the whole story;
 * - faab: FAAB moved too, valued at the league's started points per dollar (an estimate);
 * - ungraded: draft picks were involved (their value isn't known yet), there were no players, or FAAB couldn't be valued.
 */
export type TradeBasis = 'players' | 'faab' | 'ungraded';

export interface TradeResult {
  txn: TxnN;
  sides: TradeSide[];
  basis: TradeBasis;
  graded: boolean;
  /** Why the trade is ungraded, when it is. */
  reason: string | null;
  /** Started points per FAAB dollar used to value FAAB in this trade. */
  faabRate: number | null;
  /** Started points of all players moved (what the trade list is sorted by). */
  startedPoints: number;
  /** Basis for the grade scale: started points moved plus the estimated value of FAAB moved. */
  totalMoved: number;
}

export interface PlayerWeekIndex {
  /** presence/points of player on a roster in a week */
  get(week: number, rosterId: number): { has: (id: string) => boolean; pts: (id: string) => number; started: (id: string) => number | null } | null;
}

export function playerWeekIndex(d: SeasonData): PlayerWeekIndex {
  const cache = new Map<string, ReturnType<PlayerWeekIndex['get']>>();
  return {
    get(week, rosterId) {
      const key = `${week}:${rosterId}`;
      if (cache.has(key)) return cache.get(key)!;
      const tw = d.byWeek.get(week)?.find((r) => r.rosterId === rosterId);
      if (!tw) {
        cache.set(key, null);
        return null;
      }
      const players = new Set(tw.players);
      const started = new Map<string, number>();
      tw.starters.forEach((id, i) => {
        if (id && id !== '0') started.set(id, tw.startersPoints[i] ?? tw.playersPoints[id] ?? 0);
      });
      const v = { has: (id: string) => players.has(id), pts: (id: string) => tw.playersPoints[id] ?? 0, started: (id: string) => started.get(id) ?? null };
      cache.set(key, v);
      return v;
    },
  };
}

export function gradeFor(net: number, total: number): string {
  if (total < 1) return 'C';
  const r = net / total;
  return r >= 0.5 ? 'A' : r >= 0.2 ? 'B' : r > -0.2 ? 'C' : r > -0.5 ? 'D' : 'F';
}

export function analyzeTrades(
  d: SeasonData, weeks: number[], faabRate: number | null = null, decisions: WeekDecision[] = [],
): TradeResult[] {
  const idx = playerWeekIndex(d);
  const decided = new Map(decisions.map((x) => [`${x.week}:${x.rosterId}`, { ws: new Set(x.wrongStarts), wb: new Set(x.wrongBenches) }]));
  const allWeeks = [...d.byWeek.keys()].sort((a, b) => a - b);
  const out: TradeResult[] = [];
  for (const t of d.transactions) {
    if (t.type !== 'trade' || t.status !== 'complete') continue;
    const sides: TradeSide[] = t.rosterIds.map((rid) => {
      const recv = Object.entries(t.adds).filter(([, to]) => to === rid).map(([pid]) => pid);
      const sent = Object.entries(t.drops).filter(([, from]) => from === rid).map(([pid]) => pid);
      const received: PlayerTradeStat[] = recv.map((pid) => {
        const from = t.drops[pid] ?? null;
        let pointsAfter = 0, startedPoints = 0, starts = 0, weeksAfter = 0, ptsBefore = 0, weeksBefore = 0;
        let wrongStarts = 0, incorrectBenches = 0;
        for (const w of weeks) {
          if (w < t.leg) continue;
          const v = idx.get(w, rid);
          if (!v?.has(pid)) continue;
          weeksAfter++;
          pointsAfter += v.pts(pid);
          const s = v.started(pid);
          const dec = decided.get(`${w}:${rid}`);
          if (s != null) {
            startedPoints += s; starts++;
            if (dec?.ws.has(pid)) wrongStarts++;
          } else if (dec?.wb.has(pid)) incorrectBenches++;
        }
        for (const w of allWeeks) {
          if (w > t.leg || from == null) continue;
          const v = idx.get(w, from);
          if (!v?.has(pid)) continue;
          weeksBefore++;
          ptsBefore += v.pts(pid);
        }
        return {
          playerId: pid, from, to: rid,
          ppgBefore: weeksBefore ? ptsBefore / weeksBefore : null,
          ppgAfter: weeksAfter ? pointsAfter / weeksAfter : null,
          weeksAfter, pointsAfter, startedPoints, starts,
          correctStarts: starts - wrongStarts, wrongStarts, incorrectBenches,
        };
      });
      return {
        rosterId: rid, received, sentIds: sent,
        picksIn: t.picks.filter((p) => p.owner_id === rid).map((p) => `${p.season} R${p.round}`),
        picksOut: t.picks.filter((p) => p.previous_owner_id === rid).map((p) => `${p.season} R${p.round}`),
        gain: sum(received.map((r) => r.startedPoints)), gaveUp: 0,
        faabIn: sum(t.faab.filter((f) => f.to === rid).map((f) => f.amount)),
        faabOut: sum(t.faab.filter((f) => f.from === rid).map((f) => f.amount)),
        faabValue: 0, playersNet: 0, net: 0, grade: 'C',
      };
    });
    const stat = new Map<string, PlayerTradeStat>();
    for (const s of sides) for (const r of s.received) stat.set(r.playerId, r);
    for (const s of sides) s.gaveUp = sum(s.sentIds.map((id) => stat.get(id)?.startedPoints ?? 0));
    const hasPlayers = sides.some((s) => s.received.length > 0);
    const hasFaab = t.faab.length > 0;
    const hasPicks = t.picks.length > 0;
    const reason = !hasPlayers ? 'No players changed hands.'
      : hasPicks ? 'Draft picks were part of the deal and their value is not known yet.'
      : hasFaab && faabRate == null ? 'FAAB was part of the deal but this league has no waiver results to value it with.'
      : null;
    const graded = reason == null;
    const rate = hasFaab && faabRate != null ? faabRate : 0;
    const started = sum(sides.map((s) => s.gain));
    const total = started + sum(t.faab.map((f) => f.amount)) * rate;
    for (const s of sides) {
      s.playersNet = s.gain - s.gaveUp;
      s.faabValue = (s.faabIn - s.faabOut) * rate;
      s.net = s.playersNet + s.faabValue;
      s.grade = graded ? gradeFor(s.net, total) : '–';
    }
    out.push({
      txn: t, sides, graded, reason, basis: !graded ? 'ungraded' : hasFaab ? 'faab' : 'players',
      faabRate: hasFaab && faabRate != null ? faabRate : null, startedPoints: started, totalMoved: total,
    });
  }
  return out;
}

export interface TradeTeamSummary {
  rosterId: number;
  trades: number;
  /** Trades that couldn't be graded; they are left out of the numbers below. */
  ungraded: number;
  gain: number;
  gaveUp: number;
  net: number;
  wins: number;
  losses: number;
}

export function tradeSummaries(d: SeasonData, trades: TradeResult[]): TradeTeamSummary[] {
  return d.teams.map((t) => {
    const involved = trades.filter((tr) => tr.sides.some((s) => s.rosterId === t.rosterId));
    const mine = involved.filter((tr) => tr.graded).map((tr) => tr.sides.find((s) => s.rosterId === t.rosterId)!);
    return {
      rosterId: t.rosterId, trades: involved.length, ungraded: involved.length - mine.length, gain: sum(mine.map((s) => s.gain)), gaveUp: sum(mine.map((s) => s.gaveUp)),
      net: sum(mine.map((s) => s.net)), wins: mine.filter((s) => s.net > 0).length, losses: mine.filter((s) => s.net < 0).length,
    };
  });
}

/** Who trades with whom: symmetric count matrix aligned to d.teams order. */
export function tradeMatrix(d: SeasonData, trades: TradeResult[]): number[][] {
  const ids = d.teams.map((t) => t.rosterId);
  const m = ids.map(() => ids.map(() => 0));
  for (const tr of trades) {
    const r = tr.txn.rosterIds;
    for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) {
      if (i === j) continue;
      m[ids.indexOf(r[i])][ids.indexOf(r[j])]++;
    }
  }
  return m;
}
