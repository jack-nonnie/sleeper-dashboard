import { playerOf, type DraftPickN, type SeasonData } from '../data/model';
import type { PlayerTotals } from './players';
import type { PlayerContribution } from './acquisition';
import { mean, sum } from './util';

export interface PickResult {
  pick: DraftPickN;
  name: string;
  pos: string;
  points: number;
  ppg: number;
  weeksRostered: number;
  expected: number;
  /** points - expected (positive = steal, negative = bust) */
  over: number;
  /** Points this player scored while *starting* for the team that drafted him. */
  forDrafter: number;
  /** Games he started for the team that drafted him. */
  startsForDrafter: number;
  stillOnTeam: boolean;
  stillInLeague: boolean;
}

const NOISY = new Set(['K', 'DEF']);

export function analyzeDraft(
  d: SeasonData,
  totals: Map<string, PlayerTotals>,
  contribs: PlayerContribution[],
): PickResult[] {
  const picks = d.picks;
  if (!picks.length) return [];
  const teamsN = Math.max(d.teams.length, 8);
  const forDrafter = new Map(contribs.map((c) => [`${c.rosterId}:${c.playerId}`, c]));
  const rosterHas = new Map(d.rosters.map((r) => [r.roster_id, new Set(r.players ?? [])]));
  const allRostered = new Set(d.rosters.flatMap((r) => r.players ?? []));
  const info = picks.map((p) => {
    const pi = playerOf(d, p.playerId);
    const t = totals.get(p.playerId);
    return { p, pos: pi.pos === '?' ? p.pos : pi.pos, name: pi.name === p.playerId ? p.label || p.playerId : pi.name, pts: t?.points ?? 0, wk: t?.weeks ?? 0, ppg: t?.ppg ?? 0 };
  });
  return info.map((me, i) => {
    // "Players drafted around him at the same position" sets the expectation.
    let window = teamsN;
    let peers = info.filter((o, j) => j !== i && o.pos === me.pos && Math.abs(o.p.pickNo - me.p.pickNo) <= window);
    while (peers.length < 3 && window < info.length) {
      window += teamsN;
      peers = info.filter((o, j) => j !== i && o.pos === me.pos && Math.abs(o.p.pickNo - me.p.pickNo) <= window);
    }
    const expected = peers.length ? mean(peers.map((o) => o.pts)) : me.pts;
    return {
      pick: me.p, name: me.name, pos: me.pos, points: me.pts, ppg: me.ppg, weeksRostered: me.wk,
      expected, over: me.pts - expected,
      forDrafter: forDrafter.get(`${me.p.rosterId}:${me.p.playerId}`)?.points ?? 0,
      startsForDrafter: forDrafter.get(`${me.p.rosterId}:${me.p.playerId}`)?.starts ?? 0,
      stillOnTeam: rosterHas.get(me.p.rosterId)?.has(me.p.playerId) ?? false,
      stillInLeague: allRostered.has(me.p.playerId),
    };
  });
}

export function steals(rows: PickResult[], n = 10) {
  return [...rows].filter((r) => !NOISY.has(r.pos) && !r.pick.keeper).sort((a, b) => b.over - a.over).slice(0, n);
}
export function busts(rows: PickResult[], n = 10) {
  // Busts only count if the pick was early enough to matter: top half of the draft.
  const cutoff = Math.max(...rows.map((r) => r.pick.pickNo), 1) * 0.6;
  return [...rows].filter((r) => !NOISY.has(r.pos) && !r.pick.keeper && r.pick.pickNo <= cutoff).sort((a, b) => a.over - b.over).slice(0, n);
}

/** A pick compared with the players taken right before or after him at the same position. */
export interface NeighborComparison {
  pick: PickResult;
  /** The three neighbors, nearest first. */
  others: PickResult[];
  othersAvg: number;
  /** Points gap between the pick and his neighbors' average; always positive for the picks that qualify. */
  margin: number;
}

/**
 * Picks where all of the next `n` players drafted at the same position out-scored him.
 * Needs a full set of `n` later picks at the position; keepers, kickers and defenses are skipped.
 */
export function outscoredByNext(rows: PickResult[], n = 3): NeighborComparison[] {
  return neighborComparisons(rows, n, 'next');
}

/** Picks who out-scored every one of the previous `n` players drafted at the same position. */
export function outscoredPrevious(rows: PickResult[], n = 3): NeighborComparison[] {
  return neighborComparisons(rows, n, 'previous');
}

function neighborComparisons(rows: PickResult[], n: number, dir: 'next' | 'previous'): NeighborComparison[] {
  const byPos = new Map<string, PickResult[]>();
  for (const r of [...rows].sort((a, b) => a.pick.pickNo - b.pick.pickNo)) {
    const list = byPos.get(r.pos) ?? [];
    list.push(r);
    byPos.set(r.pos, list);
  }
  const out: NeighborComparison[] = [];
  for (const list of byPos.values()) {
    list.forEach((r, i) => {
      if (NOISY.has(r.pos) || r.pick.keeper) return;
      const others = dir === 'next' ? list.slice(i + 1, i + 1 + n) : list.slice(Math.max(0, i - n), i).reverse();
      if (others.length < n) return;
      const ok = others.every((o) => (dir === 'next' ? o.points > r.points : o.points < r.points));
      if (!ok) return;
      const othersAvg = mean(others.map((o) => o.points));
      out.push({ pick: r, others, othersAvg, margin: dir === 'next' ? othersAvg - r.points : r.points - othersAvg });
    });
  }
  return out.sort((a, b) => b.margin - a.margin);
}

export interface RoundStat {
  round: number;
  picks: number;
  avgPoints: number;
  avgPpg: number;
  totalPoints: number;
  /** Points scored while starting for the team that drafted the player. */
  startedPoints: number;
  /** Games started for the team that drafted the player. */
  starts: number;
  byPos: Record<string, number>; // avg points per pick at that position in this round
}

export function roundStats(rows: PickResult[]): RoundStat[] {
  const rounds = [...new Set(rows.map((r) => r.pick.round))].sort((a, b) => a - b);
  return rounds.map((round) => {
    const rs = rows.filter((r) => r.pick.round === round);
    const byPos: Record<string, number> = {};
    for (const pos of new Set(rs.map((r) => r.pos))) byPos[pos] = mean(rs.filter((r) => r.pos === pos).map((r) => r.points));
    return {
      round, picks: rs.length, avgPoints: mean(rs.map((r) => r.points)), avgPpg: mean(rs.map((r) => r.ppg)),
      totalPoints: sum(rs.map((r) => r.points)), startedPoints: sum(rs.map((r) => r.forDrafter)), starts: sum(rs.map((r) => r.startsForDrafter)), byPos,
    };
  });
}

export interface TeamDraft {
  rosterId: number;
  picks: number;
  totalPoints: number;
  forDrafter: number;
  grade: number; // sum of points over expectation
  retained: number; // share of picks still on the roster
  spent: number | null; // auction dollars
  pointsPerDollar: number | null;
}

export function teamDrafts(d: SeasonData, rows: PickResult[]): TeamDraft[] {
  return d.teams.map((t) => {
    const mine = rows.filter((r) => r.pick.rosterId === t.rosterId);
    const spent = d.draft?.type === 'auction' ? sum(mine.map((r) => r.pick.amount ?? 0)) : null;
    const total = sum(mine.map((r) => r.points));
    return {
      rosterId: t.rosterId, picks: mine.length, totalPoints: total, forDrafter: sum(mine.map((r) => r.forDrafter)),
      grade: sum(mine.map((r) => r.over)),
      retained: mine.length ? mine.filter((r) => r.stillOnTeam).length / mine.length : 0,
      spent, pointsPerDollar: spent ? total / spent : null,
    };
  });
}
