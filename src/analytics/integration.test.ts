import { beforeAll, describe, expect, it } from 'vitest';
import { demoPlayers, demoSource, DEMO_LEAGUE_ID, demoProjections } from '../data/demo';
import { fitPositions, loadSeason } from '../data/loadSeason';
import { loadPriorOrigins } from '../data/origins';
import { playerOf, type SeasonData } from '../data/model';
import { computeStandings, scheduleLuck, scheduleSwap, sortStandings } from './standings';
import { leaguePositions, slotPos } from './lineup';
import { analyzeDecisions, analyzeLineups, summarizeLineups } from './lineups';
import { buildAcquisitionIndex } from './acquisition';
import { contributions, sourceSplits, startRows } from './acquisition';
import { playerTotals } from './players';
import { analyzeDraft, outscoredByNext, outscoredPrevious, roundStats, steals, teamDrafts } from './draft';
import { analyzeTrades, tradeSummaries } from './trades';
import { analyzeClaims, biddingWars, faabRate, faabSummaries } from './waivers';
import { positionPoints, qbStacks, nemeses } from './positions';
import { flexByPosition, flexSlots, flexStarts, teamFlex } from './flex';
import { playerProjections, projectionRows, teamProjections } from './projections';
import { loadHistory, ownerRecords, headToHead } from './history';
import { sum } from './util';

let d: SeasonData;
beforeAll(async () => {
  d = await loadSeason(DEMO_LEAGUE_ID, { source: demoSource, players: demoPlayers(), isDemo: true });
});

describe('demo league through the real loader', () => {
  it('loads weeks, teams and the draft', () => {
    expect(d.teams).toHaveLength(12);
    expect(d.regularWeeks).toHaveLength(14);
    expect(d.playoffWeeks).toEqual([15, 16]);
    expect(d.picks).toHaveLength(12 * 15);
    expect(d.slots).toHaveLength(9);
  });

  it('standings match roster settings and all-play sums to n/2 per week', () => {
    const st = computeStandings(d, d.regularWeeks);
    for (const s of st) {
      const r = d.rosters.find((x) => x.roster_id === s.rosterId)!;
      expect(s.w).toBe(r.settings.wins);
      expect(s.l).toBe(r.settings.losses);
      expect(s.w + s.l + s.t).toBe(14);
      expect(Math.floor(s.pf)).toBe(r.settings.fpts);
    }
    expect(sum(st.map((s) => s.expW))).toBeCloseTo(6 * 14, 6);
    expect(sum(st.map((s) => s.w))).toBe(sum(st.map((s) => s.l)));
    expect(sortStandings(st)[0].w).toBeGreaterThanOrEqual(sortStandings(st)[11].w);
  });

  it('schedule swap diagonal equals the real record', () => {
    const st = computeStandings(d, d.regularWeeks);
    const sw = scheduleSwap(d, d.regularWeeks);
    sw.ids.forEach((id, i) => {
      const s = st.find((x) => x.rosterId === id)!;
      expect(sw.wins[i][i]).toBe(s.w + s.t / 2);
    });
  });

  it('close games and blowouts list the exact games behind each record', () => {
    for (const s of computeStandings(d, d.regularWeeks)) {
      expect(s.closeGames.filter((g) => g.result === 'W')).toHaveLength(s.closeW);
      expect(s.closeGames.filter((g) => g.result === 'L')).toHaveLength(s.closeL);
      expect(s.blowouts.filter((g) => g.result === 'W')).toHaveLength(s.blowW);
      expect(s.blowouts.filter((g) => g.result === 'L')).toHaveLength(s.blowL);
      for (const g of s.closeGames) expect(Math.abs(g.pts - g.oppPts)).toBeLessThanOrEqual(5);
      for (const g of s.blowouts) expect(Math.abs(g.pts - g.oppPts)).toBeGreaterThanOrEqual(30);
      // every listed score and opponent matches the raw weekly matchup rows
      for (const g of [...s.closeGames, ...s.blowouts]) {
        const me = d.byWeek.get(g.week)!.find((r) => r.rosterId === s.rosterId)!;
        const opp = d.byWeek.get(g.week)!.find((r) => r.rosterId === g.opp)!;
        expect(me.opponent).toBe(g.opp);
        expect(me.points).toBe(g.pts);
        expect(opp.points).toBe(g.oppPts);
        expect(opp.opponent).toBe(s.rosterId);
      }
      expect(s.closeGames.map((g) => g.week)).toEqual([...s.closeGames.map((g) => g.week)].sort((x, y) => x - y));
    }
  });

  it('schedule luck names the schedules behind each best and worst record', () => {
    const sw = scheduleSwap(d, d.regularWeeks);
    const rows = scheduleLuck(sw);
    expect(rows).toHaveLength(12);
    for (const r of rows) {
      const i = sw.ids.indexOf(r.rosterId);
      const winsOn = (id: number) => sw.wins[i][sw.ids.indexOf(id)];
      expect(r.bestIds.length).toBeGreaterThan(0);
      expect(r.worstIds.length).toBeGreaterThan(0);
      // never the team's own schedule, and every named schedule really produces that record
      expect(r.bestIds).not.toContain(r.rosterId);
      expect(r.worstIds).not.toContain(r.rosterId);
      for (const id of r.bestIds) expect(winsOn(id)).toBe(r.best);
      for (const id of r.worstIds) expect(winsOn(id)).toBe(r.worst);
      // ...and no other schedule beats the best or undercuts the worst
      for (const id of sw.ids.filter((x) => x !== r.rosterId)) {
        expect(winsOn(id)).toBeLessThanOrEqual(r.best);
        expect(winsOn(id)).toBeGreaterThanOrEqual(r.worst);
      }
      expect(r.luck).toBeCloseTo(r.actual - r.avgOther, 9);
    }
  });

  it('optimal lineup is >= actual and tracks the generator ppts', () => {
    const rows = analyzeLineups(d, d.regularWeeks);
    for (const r of rows) expect(r.optimal + 1e-9).toBeGreaterThanOrEqual(r.actual);
    const sum_ = summarizeLineups(rows, d.teams.map((t) => t.rosterId));
    for (const s of sum_) {
      const ppts = d.rosters.find((x) => x.roster_id === s.rosterId)!.settings.ppts as number;
      expect(Math.abs(s.optimal - ppts)).toBeLessThan(14); // ppts is floored per team, ours is exact
      expect(s.perfectW).toBeGreaterThanOrEqual(s.actualW);
      expect(s.actualW + s.actualL + s.actualT).toBe(14);
    }
    // both-perfect flip: independent recount of every game, ties as half a win; it can be negative
    const byKey = new Map(rows.map((r) => [`${r.week}:${r.rosterId}`, r]));
    const flips = sum_.map((s) => {
      let net = 0;
      for (const r of rows.filter((x) => x.rosterId === s.rosterId)) {
        const opp = r.opponent != null ? byKey.get(`${r.week}:${r.opponent}`) : undefined;
        if (!opp) continue;
        const score = (m: number, o: number) => (m > o ? 1 : m < o ? 0 : 0.5);
        net += score(r.optimal, opp.optimal) - score(r.actual, opp.actual);
      }
      expect(s.bothFlip).toBeCloseTo(net, 9);
      return s.bothFlip;
    });
    expect(flips.some((x) => x < 0) && flips.some((x) => x > 0)).toBe(true);
    // the flips across all teams cancel to at most the games decided differently, and never exceed 14 per team
    for (const f of flips) expect(Math.abs(f)).toBeLessThanOrEqual(14);
  });

  it('source splits add back up to starter points', () => {
    const rows = startRows(d, d.regularWeeks);
    const split = sourceSplits(d, rows);
    for (const s of split) {
      const team = d.byWeek;
      const pts = sum(d.regularWeeks.map((w) => team.get(w)!.find((r) => r.rosterId === s.rosterId)!.points));
      expect(s.totalPoints).toBeCloseTo(pts, 4);
      expect(sum(Object.values(s.points))).toBeCloseTo(pts, 4);
    }
    // a season with a draft, waivers, FA and trades should show at least draft + waiver + trade starters
    const kinds = new Set(rows.map((r) => r.source));
    expect(kinds.has('draft') && kinds.has('waiver') && kinds.has('trade')).toBe(true);
    expect(kinds.has('carried')).toBe(false);
  });

  it('draft analysis covers every pick and finds steals', () => {
    const rows = startRows(d, d.regularWeeks);
    const dr = analyzeDraft(d, playerTotals(d, d.regularWeeks), contributions(rows));
    expect(dr).toHaveLength(180);
    const rs = roundStats(dr);
    expect(rs[0].avgPoints).toBeGreaterThan(rs[rs.length - 1].avgPoints);
    expect(steals(dr, 5)[0].over).toBeGreaterThan(0);
    expect(teamDrafts(d, dr)).toHaveLength(12);
  });

  it('trades and waivers produce sane output', () => {
    const trades = analyzeTrades(d, d.regularWeeks);
    expect(trades.length).toBeGreaterThan(0);
    for (const t of trades) {
      // in a two-team trade each side's "gaveUp" is exactly the other side's "gain"
      if (t.sides.length === 2) {
        expect(t.sides[0].gaveUp).toBeCloseTo(t.sides[1].gain, 6);
        expect(t.sides[0].net + t.sides[1].net).toBeCloseTo(0, 6);
      }
    }
    expect(tradeSummaries(d, trades)).toHaveLength(12);
    const claims = analyzeClaims(d, d.regularWeeks);
    expect(claims.length).toBeGreaterThan(0);
    const contested = claims.filter((c) => c.losingBids.length);
    expect(contested.length).toBeGreaterThan(0);
    expect(biddingWars(claims).length).toBe(contested.length);
    for (const c of contested) for (const l of c.losingBids) {
      expect(Number.isFinite(l.perfectLineupPoints) && Number.isFinite(l.realisticPoints)).toBe(true);
      for (const w of l.weeks) {
        // Adding one player can never add more than his own points to a lineup...
        expect(w.perfect - w.base).toBeLessThanOrEqual(w.playerPts + 1e-9);
        // ...and with nobody dropped it can never make the best lineup worse.
        if (!l.dropped.length) expect(w.perfect + 1e-9).toBeGreaterThanOrEqual(w.base);
        // Realistic impact only applies in weeks the winner actually started him.
        if (!w.winnerStarted) expect(w.realistic).toBe(w.actual);
      }
    }
    expect(faabSummaries(d, claims)).toHaveLength(12);
  });

  it('trades with FAAB are valued at the league rate; trades with picks or no players are not graded', () => {
    const rate = faabRate(analyzeClaims(d, d.regularWeeks));
    expect(rate).not.toBeNull();
    const trades = analyzeTrades(d, d.regularWeeks, rate);
    const kinds = new Set(trades.map((t) => t.basis));
    expect(kinds.has('players') && kinds.has('faab') && kinds.has('ungraded')).toBe(true);
    // a player-for-FAAB trade exists in the demo, and neither side is automatically an A or an F
    const sells = trades.filter((t) => t.txn.faab.length && t.sides.some((s) => s.received.length === 0));
    expect(sells.length).toBeGreaterThan(0);
    for (const t of trades) {
      expect(t.startedPoints).toBeCloseTo(sum(t.sides.map((s) => s.gain)), 6);
      if (t.txn.picks.length || !t.sides.some((s) => s.received.length)) {
        expect(t.graded).toBe(false);
        expect(t.sides.every((s) => s.grade === '–')).toBe(true);
      } else {
        expect(t.graded).toBe(true);
        expect(t.sides.every((s) => 'ABCDF'.includes(s.grade))).toBe(true);
      }
      for (const s of t.sides) {
        expect(s.playersNet).toBeCloseTo(s.gain - s.gaveUp, 6);
        const f = t.txn.faab;
        expect(s.faabIn).toBe(sum(f.filter((x) => x.to === s.rosterId).map((x) => x.amount)));
        expect(s.net).toBeCloseTo(s.playersNet + s.faabValue, 6);
      }
      if (t.sides.length === 2) expect(t.sides[0].net + t.sides[1].net).toBeCloseTo(0, 6);
    }
    // the FAAB estimate moves the player-side's net toward the middle compared with ignoring FAAB
    for (const t of sells) {
      if (!t.graded) continue;
      const seller = t.sides.find((s) => s.faabIn > 0)!;
      expect(seller.faabValue).toBeCloseTo(seller.faabIn * rate!, 6);
      expect(seller.net).toBeCloseTo(seller.playersNet + seller.faabIn * rate!, 6);
    }
    // team summaries only count graded trades and report how many were skipped
    for (const x of tradeSummaries(d, trades)) {
      const mine = trades.filter((t) => t.sides.some((s) => s.rosterId === x.rosterId));
      expect(x.trades).toBe(mine.length);
      expect(x.ungraded).toBe(mine.filter((t) => !t.graded).length);
      expect(x.net).toBeCloseTo(sum(mine.filter((t) => t.graded).map((t) => t.sides.find((s) => s.rosterId === x.rosterId)!.net)), 6);
    }
    // without a rate FAAB trades can't be graded
    const noRate = analyzeTrades(d, d.regularWeeks, null);
    for (const t of noRate.filter((x) => x.txn.faab.length)) expect(t.graded).toBe(false);
  });

  it('traded players carry correct starts and incorrect benches from the perfect lineup', () => {
    const dec = analyzeDecisions(d, d.regularWeeks, buildAcquisitionIndex(d).sourceAt);
    const trades = analyzeTrades(d, d.regularWeeks, null, dec.weeks);
    const byKey = new Map(dec.weeks.map((x) => [`${x.week}:${x.rosterId}`, x]));
    let anyWrongStart = false, anyBench = false;
    for (const t of trades) for (const s of t.sides) for (const r of s.received) {
      expect(r.correctStarts + r.wrongStarts).toBe(r.starts);
      expect(r.correctStarts).toBeGreaterThanOrEqual(0);
      expect(r.incorrectBenches).toBeLessThanOrEqual(r.weeksAfter - r.starts);
      // recount independently from the per-week lists, only for weeks on or after the trade
      let ws = 0, ib = 0;
      for (const w of d.regularWeeks) {
        if (w < t.txn.leg) continue;
        const tw = d.byWeek.get(w)?.find((x) => x.rosterId === s.rosterId);
        if (!tw?.players.includes(r.playerId)) continue;
        const x = byKey.get(`${w}:${s.rosterId}`)!;
        if (x.wrongStarts.includes(r.playerId)) ws++;
        if (x.wrongBenches.includes(r.playerId)) ib++;
      }
      expect(r.wrongStarts).toBe(ws);
      expect(r.incorrectBenches).toBe(ib);
      if (ws) anyWrongStart = true;
      if (ib) anyBench = true;
    }
    expect(anyWrongStart || anyBench).toBe(true);
  });

  it('pickups report points per dollar (N/A when free) and start decisions after the claim', () => {
    const dec = analyzeDecisions(d, d.regularWeeks, buildAcquisitionIndex(d).sourceAt);
    const claims = analyzeClaims(d, d.regularWeeks, dec.weeks);
    const byKey = new Map(dec.weeks.map((x) => [`${x.week}:${x.rosterId}`, x]));
    expect(claims.some((c) => !c.bid)).toBe(true);
    expect(claims.some((c) => (c.bid ?? 0) > 0)).toBe(true);
    for (const c of claims) {
      if (!c.bid) expect(c.pointsPerDollar).toBeNull();
      else expect(c.pointsPerDollar).toBeCloseTo(c.startedPoints / c.bid, 9);
      expect(c.correctStarts + c.wrongStarts).toBe(c.starts);
      let ws = 0, ib = 0;
      for (const w of d.regularWeeks) {
        if (w < c.txn.leg) continue;
        const tw = d.byWeek.get(w)?.find((x) => x.rosterId === c.rosterId);
        if (!tw?.players.includes(c.playerId)) continue;
        const x = byKey.get(`${w}:${c.rosterId}`)!;
        if (x.wrongStarts.includes(c.playerId)) ws++;
        if (x.wrongBenches.includes(c.playerId)) ib++;
      }
      expect(c.wrongStarts).toBe(ws);
      expect(c.incorrectBenches).toBe(ib);
    }
    // team FAAB efficiency rows add up their pickups' start decisions
    for (const f of faabSummaries(d, claims)) {
      const mine = claims.filter((c) => c.rosterId === f.rosterId);
      expect(f.starts).toBe(sum(mine.map((c) => c.starts)));
      expect(f.correctStarts).toBe(sum(mine.map((c) => c.correctStarts)));
      expect(f.incorrectBenches).toBe(sum(mine.map((c) => c.incorrectBenches)));
      expect(f.correctStarts).toBeLessThanOrEqual(f.starts);
    }
  });

  it('flex analysis reads the flex slot from every lineup', () => {
    const slots = flexSlots(d);
    expect(slots.map((x) => x.slot)).toEqual(['FLEX']);
    const rows = flexStarts(d, d.regularWeeks);
    // one flex start per team-week
    expect(rows).toHaveLength(12 * d.regularWeeks.length);
    for (const r of rows) {
      const tw = d.byWeek.get(r.week)!.find((t) => t.rosterId === r.rosterId)!;
      expect(tw.starters[slots[0].index]).toBe(r.playerId);
      expect(['RB', 'WR', 'TE']).toContain(r.pos);
      // best eligible bench player, recomputed
      const bench = tw.players.filter((id) => !tw.starters.includes(id) && ['RB', 'WR', 'TE'].includes(playerOf(d, id).pos));
      const best = Math.max(0, ...bench.map((id) => tw.playersPoints[id] ?? 0));
      expect(r.left).toBeCloseTo(Math.max(0, best - r.points), 9);
      if (r.altId) expect(bench).toContain(r.altId);
    }
    const pos = flexByPosition(rows);
    expect(sum(pos.map((x) => x.starts))).toBe(rows.length);
    expect(sum(pos.map((x) => x.share))).toBeCloseTo(1, 9);
    const teams = teamFlex(d, rows);
    expect(sum(teams.map((t) => t.starts))).toBe(rows.length);
    for (const t of teams) {
      expect(sum(Object.values(t.byPos))).toBe(t.starts);
      expect(t.switches).toBeLessThanOrEqual(Math.max(0, t.starts - 1));
      expect(t.bestPickRate).toBeGreaterThanOrEqual(0);
      expect(t.bestPickRate).toBeLessThanOrEqual(1);
      if (t.topPos) expect(t.byPos[t.topPos]).toBe(Math.max(...Object.values(t.byPos)));
    }
    // a lineup with SUPER_FLEX and REC_FLEX slots is recognised and numbered
    const fake = { ...d, slots: ['QB', 'FLEX', 'FLEX', 'SUPER_FLEX', 'REC_FLEX'] };
    expect(flexSlots(fake).map((x) => x.label)).toEqual(['FLEX 1', 'FLEX 2', 'SUPER FLEX', 'REC FLEX']);
  });

  it('start decisions agree with perfect lineups', () => {
    const { players, weeks } = analyzeDecisions(d, d.regularWeeks, buildAcquisitionIndex(d).sourceAt);
    const lineups = analyzeLineups(d, d.regularWeeks);
    const byKey = new Map(lineups.map((r) => [`${r.week}:${r.rosterId}`, r]));
    let anyWrong = false;
    for (const wk of weeks) {
      const tw = d.byWeek.get(wk.week)!.find((t) => t.rosterId === wk.rosterId)!;
      const row = byKey.get(`${wk.week}:${wk.rosterId}`)!;
      for (const id of wk.wrongStarts) expect(tw.starters).toContain(id);
      for (const id of wk.wrongBenches) {
        expect(tw.players).toContain(id);
        expect(tw.starters).not.toContain(id);
      }
      // swapping every wrong start for every wrongly benched player recovers the gap to the perfect lineup
      const pts = (id: string) => tw.playersPoints[id] ?? 0;
      const gain = sum(wk.wrongBenches.map(pts)) - sum(wk.wrongStarts.map(pts));
      expect(gain).toBeCloseTo(row.optimal - row.actual, 4);
      if (row.optimal - row.actual < 1e-9) expect(wk.wrongStarts).toHaveLength(0);
      if (wk.wrongStarts.length) anyWrong = true;
      expect(wk.wrongStarts.length).toBe(wk.wrongBenches.length);
    }
    expect(anyWrong).toBe(true);
    // per-player tallies add up to the per-week lists and to the start rows
    expect(sum(players.map((p) => p.wrongStarts))).toBe(sum(weeks.map((w) => w.wrongStarts.length)));
    expect(sum(players.map((p) => p.wrongBenches))).toBe(sum(weeks.map((w) => w.wrongBenches.length)));
    const contrib = contributions(startRows(d, d.regularWeeks));
    expect(sum(players.map((p) => p.starts))).toBe(sum(contrib.map((c) => c.starts)));
    expect(sum(players.map((p) => p.points))).toBeCloseTo(sum(contrib.map((c) => c.points)), 4);
  });

  it('started points and starts by draft round match the contributions of the drafting team', () => {
    const contrib = contributions(startRows(d, d.regularWeeks));
    const rows = analyzeDraft(d, playerTotals(d, d.regularWeeks), contrib);
    const rounds = roundStats(rows);
    const drafted = new Set(d.picks.map((p) => `${p.rosterId}:${p.playerId}`));
    const mine = contrib.filter((c) => drafted.has(`${c.rosterId}:${c.playerId}`));
    expect(sum(rounds.map((r) => r.startedPoints))).toBeCloseTo(sum(mine.map((c) => c.points)), 6);
    expect(sum(rounds.map((r) => r.starts))).toBe(sum(mine.map((c) => c.starts)));
    for (const r of rounds) expect(r.startedPoints).toBeLessThanOrEqual(r.totalPoints + 1e-6);
  });

  it('neighbor comparisons only list picks that beat / lost to all three neighbors at the position', () => {
    const rows = analyzeDraft(d, playerTotals(d, d.regularWeeks), contributions(startRows(d, d.regularWeeks)));
    const byPos = (pos: string) => rows.filter((r) => r.pos === pos).sort((a, b) => a.pick.pickNo - b.pick.pickNo);
    const next = outscoredByNext(rows);
    const prev = outscoredPrevious(rows);
    expect(next.length + prev.length).toBeGreaterThan(0);
    for (const c of next) {
      const list = byPos(c.pick.pos);
      const i = list.findIndex((r) => r.pick.pickNo === c.pick.pick.pickNo);
      expect(c.others.map((o) => o.pick.pickNo)).toEqual(list.slice(i + 1, i + 4).map((o) => o.pick.pickNo));
      for (const o of c.others) expect(o.points).toBeGreaterThan(c.pick.points);
      expect(c.margin).toBeGreaterThan(0);
    }
    for (const c of prev) {
      const list = byPos(c.pick.pos);
      const i = list.findIndex((r) => r.pick.pickNo === c.pick.pick.pickNo);
      expect(c.others.map((o) => o.pick.pickNo)).toEqual(list.slice(i - 3, i).reverse().map((o) => o.pick.pickNo));
      for (const o of c.others) expect(o.points).toBeLessThan(c.pick.points);
    }
    expect(next.map((c) => c.margin)).toEqual([...next.map((c) => c.margin)].sort((a, b) => b - a));
  });

  it('positions, stacks, nemesis, projections', () => {
    const rows = startRows(d, d.regularWeeks);
    const pp = positionPoints(d, rows);
    expect(pp.positions).toContain('QB');
    expect(qbStacks(d, d.regularWeeks)).toHaveLength(12);
    expect(nemeses(d, d.regularWeeks).length).toBeGreaterThan(0);
    const proj = demoProjections(DEMO_LEAGUE_ID)!;
    const prow = projectionRows(d, proj, d.regularWeeks);
    expect(prow.length).toBeGreaterThan(1000);
    const tp = teamProjections(d, prow, d.regularWeeks);
    expect(tp).toHaveLength(12);
    // boom / bust counts: strict thresholds on started weeks that have a projection
    const stats = playerProjections(prow, 'all', 1);
    expect(stats.some((x) => x.over150 > 0) && stats.some((x) => x.under50 > 0)).toBe(true);
    for (const x of stats) {
      const mine = prow.filter((r) => r.started && r.playerId === x.id);
      expect(x.n).toBe(mine.length);
      expect(x.over150).toBe(mine.filter((r) => r.projected > 0 && r.actual > 1.5 * r.projected).length);
      expect(x.under50).toBe(mine.filter((r) => r.projected > 0 && r.actual < 0.5 * r.projected).length);
      expect(x.over150 + x.under50).toBeLessThanOrEqual(x.n);
      expect(x.diff).toBeCloseTo(sum(mine.map((r) => r.actual - r.projected)), 6);
    }
    // filtering by team only keeps that team's starts
    const t1 = playerProjections(prow, 1, 1);
    expect(sum(t1.map((x) => x.n))).toBe(prow.filter((r) => r.started && r.rosterId === 1).length);
    // position filter: only that position's starts; the positions together cover every start
    const positions = [...new Set(prow.filter((r) => r.started).map((r) => r.pos))];
    expect(positions).toContain('QB');
    for (const pos of positions) {
      const got = playerProjections(prow, 'all', 1, pos);
      expect(sum(got.map((x) => x.n))).toBe(prow.filter((r) => r.started && r.pos === pos).length);
      expect(got.every((x) => playerOf(d, x.id).pos === pos)).toBe(true);
    }
    expect(sum(positions.map((p) => sum(playerProjections(prow, 'all', 1, p).map((x) => x.n))))).toBe(sum(stats.map((x) => x.n)));
    // FLEX counts only starts made in a flex slot, and agrees with the flex analysis
    const flex = playerProjections(prow, 'all', 1, 'FLEX');
    expect(sum(flex.map((x) => x.n))).toBe(prow.filter((r) => r.started && r.inFlex).length);
    expect(sum(flex.map((x) => x.n))).toBeGreaterThan(0);
    expect(sum(flex.map((x) => x.n))).toBeLessThan(sum(stats.map((x) => x.n)));
    // team and position filters combine
    const both = playerProjections(prow, 1, 1, 'FLEX');
    expect(sum(both.map((x) => x.n))).toBe(prow.filter((r) => r.started && r.inFlex && r.rosterId === 1).length);
  });

  it('history follows previous_league_id', async () => {
    const h = await loadHistory(DEMO_LEAGUE_ID, demoSource);
    expect(h.map((s) => s.data.season)).toEqual(['2023', '2024', '2025']);
    expect(h.every((s) => s.champion != null)).toBe(true);
    const owners = ownerRecords(h);
    expect(owners).toHaveLength(12);
    expect(sum(owners.map((o) => o.titles))).toBe(3);
    const hh = headToHead(h, owners);
    expect(sum(hh.wins.flat())).toBeGreaterThan(100);
  });

  it('dynasty demo: carried-over players are traced to initial draft, rookie draft, waiver, free agent or trade', async () => {
    const id = 'demo-dynasty';
    const dd = await loadSeason(id, { source: demoSource, players: demoPlayers(id), isDemo: true });
    expect(dd.league.settings.type).toBe(2);
    expect(dd.picks).toHaveLength(36); // a 3-round rookie draft this season
    const prior = await loadPriorOrigins(id, demoSource);
    expect(prior.seasons).toBe(2);
    const rows = startRows(dd, dd.regularWeeks, prior);
    const kinds = new Set(rows.map((r) => r.source));
    expect(kinds.has('initial_draft') && kinds.has('rookie_draft') && kinds.has('waiver') && kinds.has('trade')).toBe(true);
    expect(kinds.has('draft')).toBe(false);
    expect(kinds.has('carried')).toBe(false); // every player on a roster has a traceable add
    // without history the same rows leave carried-over players unattributed
    const bare = startRows(dd, dd.regularWeeks);
    expect(bare.filter((r) => r.source === 'carried').length).toBeGreaterThan(rows.length / 2);
    // rookies drafted this season are the only 'rookie_draft' players who were not carried over
    const thisYear = new Set(dd.picks.map((p) => `${p.rosterId}:${p.playerId}`));
    expect(rows.some((r) => r.source === 'rookie_draft' && thisYear.has(`${r.rosterId}:${r.playerId}`))).toBe(true);
    // totals still add up
    const split = sourceSplits(dd, rows);
    for (const sp of split) expect(sum(Object.values(sp.starts))).toBe(sp.totalStarts);
    // a redraft league is unaffected
    expect(startRows(d, d.regularWeeks).some((r) => r.source === 'initial_draft' || r.source === 'rookie_draft')).toBe(false);
  });

  it('two-way players listed as DB never create a DB position in a league that cannot start one', () => {
    const starts = startRows(d, d.regularWeeks);
    const wr = starts.find((r) => r.slot === 'WR')!;
    const flexRow = starts.find((r) => r.slot === 'FLEX' && playerOf(d, r.playerId).pos === 'RB')!;
    const twoWay = (id: string) => ({ ...playerOf(d, id), pos: 'DB', positions: ['DB', playerOf(d, id).pos] });
    const odd: SeasonData = { ...d, players: { ...d.players, [wr.playerId]: twoWay(wr.playerId), [flexRow.playerId]: twoWay(flexRow.playerId) } };
    // loading normalizes the dictionary to what the league can start
    const fixed = fitPositions(odd.players, d.slots);
    expect(fixed[wr.playerId].pos).toBe('WR');
    expect(fixed[flexRow.playerId].pos).toBe('RB');
    expect(fixed[wr.playerId]).not.toBe(odd.players[wr.playerId]);
    expect(fitPositions(d.players, d.slots)).toBe(d.players); // nothing to change: same object, no copy
    // even without that, anything aggregated by position uses the slot he started in
    const rows = startRows(odd, odd.regularWeeks);
    const pp = positionPoints(odd, rows);
    expect(pp.positions).not.toContain('DB');
    expect(flexStarts(odd, odd.regularWeeks).some((f) => f.pos === 'DB')).toBe(false);
    expect(projectionRows(odd, demoProjections(DEMO_LEAGUE_ID)!, odd.regularWeeks).some((r) => r.started && r.pos === 'DB')).toBe(false);
    // his points land under the position of the slot he filled
    const base = positionPoints(d, startRows(d, d.regularWeeks));
    for (const pos of base.positions) expect(sum([...pp.byTeam.values()].map((m) => m[pos] ?? 0))).toBeCloseTo(sum([...base.byTeam.values()].map((m) => m[pos] ?? 0)), 4);
  });

  it('slotPos and leaguePositions follow the lineup (IDP slots keep DB)', () => {
    expect(slotPos('WR', { pos: 'DB', positions: ['DB'] })).toBe('WR');
    expect(slotPos('FLEX', { pos: 'DB', positions: ['DB', 'WR'] })).toBe('WR');
    expect(slotPos('FLEX', { pos: 'TE', positions: ['TE'] })).toBe('TE');
    expect(slotPos('WEIRD', { pos: 'QB', positions: ['QB'] })).toBe('QB');
    expect(slotPos(undefined, { pos: 'RB', positions: ['RB'] })).toBe('RB');
    expect([...leaguePositions(['QB', 'RB', 'FLEX', 'K', 'DEF'])].sort()).toEqual(['DEF', 'K', 'QB', 'RB', 'TE', 'WR']);
    const idp = ['QB', 'RB', 'WR', 'DL', 'LB', 'IDP_FLEX'];
    expect(leaguePositions(idp).has('DB')).toBe(true);
    const dbOnly = { id: 'x', name: 'x', pos: 'DB', positions: ['DB'], team: 'X', age: null, exp: null };
    expect(fitPositions({ x: dbOnly }, idp).x.pos).toBe('DB');
    expect(slotPos('IDP_FLEX', dbOnly)).toBe('DB');
  });
});
