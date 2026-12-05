import { playerOf, type SeasonData, type TxnN } from '../data/model';
import { candidatesFor, type WeekDecision } from './lineups';
import { optimalLineup } from './lineup';
import { playerWeekIndex } from './trades';
import { sum } from './util';

export interface Claim {
  txn: TxnN;
  rosterId: number;
  playerId: string;
  bid: number | null;
  dropped: string[];
  weeksHeld: number;
  pointsHeld: number; // all points while he was on the roster
  startedPoints: number;
  starts: number;
  ppgStarted: number;
  /** Started points per FAAB dollar; null (N/A) when nothing was paid ($0 or a free-agent pickup). */
  pointsPerDollar: number | null;
  /** Starts (from the claim on) where he was also in that team's perfect lineup. */
  correctStarts: number;
  /** Starts where he was not in that team's perfect lineup. */
  wrongStarts: number;
  /** Benched weeks where he was in that team's perfect lineup. */
  incorrectBenches: number;
  losingBids: LosingBid[];
}

export interface LosingBid {
  rosterId: number;
  bid: number | null;
  dropped: string[];
  /** Player's weeks on the winning roster the losing team could have used him. */
  weeks: WeekImpact[];
  realisticPoints: number;
  perfectLineupPoints: number;
  flipsToWin: number;
  flipsToLoss: number;
}

export interface WeekImpact {
  week: number;
  playerPts: number;
  winnerStarted: boolean;
  actual: number;
  realistic: number;
  /** Best possible lineup score without (base) / with (perfect) the player. */
  base: number;
  perfect: number;
  opp: number | null;
}

/** Group failed claims onto the winning claim for the same player in the same leg. */
export function analyzeClaims(d: SeasonData, weeks: number[], decisions: WeekDecision[] = []): Claim[] {
  const idx = playerWeekIndex(d);
  const decided = new Map(decisions.map((x) => [`${x.week}:${x.rosterId}`, { ws: new Set(x.wrongStarts), wb: new Set(x.wrongBenches) }]));
  const claims: Claim[] = [];
  const waiverTxns = d.transactions.filter((t) => t.type === 'waiver' || t.type === 'free_agent');
  const failed = d.transactions.filter((t) => t.type === 'waiver' && t.status === 'failed');
  for (const t of waiverTxns) {
    if (t.status !== 'complete') continue;
    for (const [pid, rid] of Object.entries(t.adds)) {
      let weeksHeld = 0, pointsHeld = 0, startedPoints = 0, starts = 0, wrongStarts = 0, incorrectBenches = 0;
      for (const w of weeks) {
        if (w < t.leg) continue;
        const v = idx.get(w, rid);
        if (!v?.has(pid)) continue;
        weeksHeld++;
        pointsHeld += v.pts(pid);
        const s = v.started(pid);
        const dec = decided.get(`${w}:${rid}`);
        if (s != null) {
          startedPoints += s; starts++;
          if (dec?.ws.has(pid)) wrongStarts++;
        } else if (dec?.wb.has(pid)) incorrectBenches++;
      }
      const losers = t.type === 'waiver'
        ? failed.filter((f) => f.leg === t.leg && f.adds[pid] != null && f.adds[pid] !== rid)
        : [];
      const losingBids = losers.map((f) => impactOfMissedClaim(d, idx, weeks, t, f, pid, rid));
      claims.push({
        txn: t, rosterId: rid, playerId: pid, bid: t.bid,
        dropped: Object.entries(t.drops).filter(([, r]) => r === rid).map(([p]) => p),
        weeksHeld, pointsHeld, startedPoints, starts,
        ppgStarted: starts ? startedPoints / starts : 0,
        pointsPerDollar: t.bid && t.bid > 0 ? startedPoints / t.bid : null,
        correctStarts: starts - wrongStarts, wrongStarts, incorrectBenches,
        losingBids,
      });
    }
  }
  return claims;
}

/**
 * What would the team that lost the bid have gotten from the player?
 * - realistic: only in weeks the winner actually started him, and he joins the losing team's actual starters
 * - perfect:   every week he was on the winner's roster, the losing team re-optimizes its whole roster
 * The player the loser planned to drop (from the failed claim) is removed from its pool.
 */
function impactOfMissedClaim(
  d: SeasonData, idx: ReturnType<typeof playerWeekIndex>, weeks: number[],
  win: TxnN, lost: TxnN, pid: string, winnerId: number,
): LosingBid {
  const loserId = lost.adds[pid];
  const dropped = Object.entries(lost.drops).filter(([, r]) => r === loserId).map(([p]) => p);
  const info = playerOf(d, pid);
  const out: WeekImpact[] = [];
  for (const w of weeks) {
    if (w < win.leg) continue;
    const wv = idx.get(w, winnerId);
    if (!wv?.has(pid)) continue;
    const tw = d.byWeek.get(w)?.find((r) => r.rosterId === loserId);
    if (!tw) continue;
    const playerPts = wv.pts(pid);
    const winnerStarted = wv.started(pid) != null;
    const full = candidatesFor(d, tw);
    const pool = full.filter((c) => !dropped.includes(c.id));
    const startSet = new Set(tw.starters);
    const added = { id: pid, points: playerPts, positions: info.positions };
    // realistic: only in weeks the winner started him, and only the loser's actual starters (minus the drop) are in play
    const realistic = winnerStarted
      ? optimalLineup(d.slots, [...pool.filter((c) => startSet.has(c.id)), added]).total
      : tw.points;
    const base = optimalLineup(d.slots, full).total;
    const perfect = optimalLineup(d.slots, [...pool, added]).total;
    out.push({ week: w, playerPts, winnerStarted, actual: tw.points, realistic, base, perfect, opp: tw.oppPoints });
  }
  let flipsToWin = 0, flipsToLoss = 0;
  for (const wi of out) {
    if (wi.opp == null) continue;
    if (wi.actual < wi.opp && wi.realistic > wi.opp) flipsToWin++;
    if (wi.actual > wi.opp && wi.realistic < wi.opp) flipsToLoss++;
  }
  return {
    rosterId: loserId, bid: lost.bid, dropped, weeks: out,
    realisticPoints: sum(out.map((o) => o.realistic - o.actual)),
    perfectLineupPoints: sum(out.map((o) => o.perfect - o.base)),
    flipsToWin, flipsToLoss,
  };
}

/** League-wide started points per FAAB dollar on winning waiver bids; null when there is nothing to base it on. */
export function faabRate(claims: Claim[]): number | null {
  const paid = claims.filter((c) => (c.bid ?? 0) > 0);
  const spent = sum(paid.map((c) => c.bid ?? 0));
  const pts = sum(paid.map((c) => c.startedPoints));
  return spent > 0 && pts > 0 ? pts / spent : null;
}

export interface TeamFaab {
  rosterId: number;
  claims: number;
  spent: number;
  budget: number | null;
  startedPoints: number;
  pointsPerDollar: number | null;
  /** Sleeper's own season counter of roster transactions (`total_moves`), read as-is. */
  moves: number;
  /** Starts by this team's pickups, and how many were in that week's perfect lineup. */
  starts: number;
  correctStarts: number;
  /** Weeks a pickup sat on the bench although he was in that week's perfect lineup. */
  incorrectBenches: number;
}

export function faabSummaries(d: SeasonData, claims: Claim[]): TeamFaab[] {
  const budget = (d.league.settings.waiver_budget as number | undefined) ?? null;
  return d.teams.map((t) => {
    const mine = claims.filter((c) => c.rosterId === t.rosterId);
    const spent = sum(mine.map((c) => c.bid ?? 0));
    const startedPoints = sum(mine.map((c) => c.startedPoints));
    const roster = d.rosters.find((r) => r.roster_id === t.rosterId);
    return {
      rosterId: t.rosterId, claims: mine.length, spent, budget: budget || null, startedPoints,
      pointsPerDollar: spent > 0 ? startedPoints / spent : null,
      starts: sum(mine.map((c) => c.starts)),
      correctStarts: sum(mine.map((c) => c.correctStarts)),
      incorrectBenches: sum(mine.map((c) => c.incorrectBenches)),
      moves: (roster?.settings.total_moves as number | undefined) ?? mine.length,
    };
  });
}

export interface BiddingWar {
  playerId: string;
  leg: number;
  winner: number;
  winningBid: number;
  bids: { rosterId: number; bid: number }[];
  margin: number; // winning bid - best losing bid
}

export function biddingWars(claims: Claim[]): BiddingWar[] {
  return claims
    .filter((c) => c.losingBids.length && c.bid != null)
    .map((c) => {
      const bids = c.losingBids.map((l) => ({ rosterId: l.rosterId, bid: l.bid ?? 0 }));
      const best = Math.max(...bids.map((b) => b.bid));
      return { playerId: c.playerId, leg: c.txn.leg, winner: c.rosterId, winningBid: c.bid ?? 0, bids, margin: (c.bid ?? 0) - best };
    })
    .sort((a, b) => b.bids.length - a.bids.length || b.winningBid - a.winningBid);
}

/** Players a team dropped who then scored the most for someone else. */
export function oneThatGotAway(d: SeasonData, weeks: number[]) {
  const idx = playerWeekIndex(d);
  const rows: { rosterId: number; playerId: string; dropLeg: number; newTeam: number | null; pointsAfter: number; startedAfter: number }[] = [];
  for (const t of d.transactions) {
    if (t.status !== 'complete' || t.type === 'trade') continue;
    for (const [pid, rid] of Object.entries(t.drops)) {
      let pointsAfter = 0, startedAfter = 0, newTeam: number | null = null;
      for (const w of weeks) {
        if (w < t.leg) continue;
        for (const team of d.teams) {
          if (team.rosterId === rid) continue;
          const v = idx.get(w, team.rosterId);
          if (!v?.has(pid)) continue;
          pointsAfter += v.pts(pid);
          startedAfter += v.started(pid) ?? 0;
          newTeam = team.rosterId;
        }
      }
      if (startedAfter > 0) rows.push({ rosterId: rid, playerId: pid, dropLeg: t.leg, newTeam, pointsAfter, startedAfter });
    }
  }
  return rows.sort((a, b) => b.startedAfter - a.startedAfter);
}
