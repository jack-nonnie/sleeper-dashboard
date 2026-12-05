import type { SeasonData, TxnN } from '../data/model';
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
}

export interface TradeSide {
  rosterId: number;
  received: PlayerTradeStat[];
  sentIds: string[];
  picksIn: string[];
  picksOut: string[];
  gain: number; // started points produced for this team by players it received
  gaveUp: number; // started points produced for other teams by players it sent
  net: number;
  grade: string;
}

export interface TradeResult {
  txn: TxnN;
  sides: TradeSide[];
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

export function analyzeTrades(d: SeasonData, weeks: number[]): TradeResult[] {
  const idx = playerWeekIndex(d);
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
        for (const w of weeks) {
          if (w < t.leg) continue;
          const v = idx.get(w, rid);
          if (!v?.has(pid)) continue;
          weeksAfter++;
          pointsAfter += v.pts(pid);
          const s = v.started(pid);
          if (s != null) { startedPoints += s; starts++; }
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
        };
      });
      return {
        rosterId: rid, received, sentIds: sent,
        picksIn: t.picks.filter((p) => p.owner_id === rid).map((p) => `${p.season} R${p.round}`),
        picksOut: t.picks.filter((p) => p.previous_owner_id === rid).map((p) => `${p.season} R${p.round}`),
        gain: sum(received.map((r) => r.startedPoints)), gaveUp: 0, net: 0, grade: 'C',
      };
    });
    const stat = new Map<string, PlayerTradeStat>();
    for (const s of sides) for (const r of s.received) stat.set(r.playerId, r);
    for (const s of sides) s.gaveUp = sum(s.sentIds.map((id) => stat.get(id)?.startedPoints ?? 0));
    const total = sum(sides.map((s) => s.gain));
    for (const s of sides) {
      s.net = s.gain - s.gaveUp;
      s.grade = gradeFor(s.net, total);
    }
    out.push({ txn: t, sides, totalMoved: total });
  }
  return out;
}

export interface TradeTeamSummary {
  rosterId: number;
  trades: number;
  gain: number;
  gaveUp: number;
  net: number;
  wins: number;
  losses: number;
}

export function tradeSummaries(d: SeasonData, trades: TradeResult[]): TradeTeamSummary[] {
  return d.teams.map((t) => {
    const mine = trades.map((tr) => tr.sides.find((s) => s.rosterId === t.rosterId)).filter((s): s is TradeSide => !!s);
    return {
      rosterId: t.rosterId, trades: mine.length, gain: sum(mine.map((s) => s.gain)), gaveUp: sum(mine.map((s) => s.gaveUp)),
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
