import type { Projections, SeasonData, StatPoints } from '../data/model';
import { buildAcquisitionIndex, contributions, isDynasty, sourceSplits, startRows, type PriorOrigins } from './acquisition';
import { analyzeDraft } from './draft';
import { flexByPosition, flexStarts, teamFlex } from './flex';
import { analyzeDecisions, analyzeLineups, summarizeLineups, swapLeaders } from './lineups';
import { playerTotals } from './players';
import { nemeses, nflExposure, positionPoints, qbStacks } from './positions';
import { projectionRows, teamProjections } from './projections';
import { computeStandings, powerRankings, scheduleLuck, scheduleSwap } from './standings';
import { analyzeTrades, tradeMatrix, tradeSummaries } from './trades';
import { analyzeClaims, biddingWars, faabRate, faabSummaries, oneThatGotAway } from './waivers';
import { weeklyAwards, rankByWeek } from './weekly';

/** Lazily computes and caches every analysis for one season + week scope. */
export class Analytics {
  private cache = new Map<string, unknown>();
  constructor(
    readonly d: SeasonData,
    readonly weeks: number[],
    readonly proj: Projections | null,
    readonly statPoints: StatPoints | null,
    /** Dynasty leagues: where players already on a roster at the start of the season came from. */
    readonly prior: PriorOrigins | null = null,
  ) {}

  private memo<T>(key: string, fn: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, fn());
    return this.cache.get(key) as T;
  }

  get dynasty() { return isDynasty(this.d); }
  get teamIds() { return this.d.teams.map((t) => t.rosterId); }
  get standings() { return this.memo('standings', () => computeStandings(this.d, this.weeks)); }
  get power() { return this.memo('power', () => powerRankings(this.standings)); }
  get swap() { return this.memo('swap', () => scheduleSwap(this.d, this.weeks)); }
  get scheduleLuck() { return this.memo('scheduleLuck', () => scheduleLuck(this.swap)); }
  get lineups() { return this.memo('lineups', () => analyzeLineups(this.d, this.weeks)); }
  get lineupSummary() { return this.memo('lineupSummary', () => summarizeLineups(this.lineups, this.teamIds)); }
  get swaps() { return this.memo('swaps', () => this.lineups.flatMap((l) => l.swaps)); }
  get swapLeaders() { return this.memo('swapLeaders', () => swapLeaders(this.swaps)); }
  get decisions() { return this.memo('decisions', () => analyzeDecisions(this.d, this.weeks, buildAcquisitionIndex(this.d, this.prior).sourceAt)); }
  get starts() { return this.memo('starts', () => startRows(this.d, this.weeks, this.prior)); }
  get splits() { return this.memo('splits', () => sourceSplits(this.d, this.starts)); }
  get contribs() { return this.memo('contribs', () => contributions(this.starts)); }
  get totals() { return this.memo('totals', () => playerTotals(this.d, this.weeks, this.statPoints ?? undefined)); }
  get draft() { return this.memo('draft', () => analyzeDraft(this.d, this.totals, this.contribs)); }
  get faabRate() { return this.memo('faabRate', () => faabRate(this.claims)); }
  get trades() { return this.memo('trades', () => analyzeTrades(this.d, this.weeks, this.faabRate, this.decisions.weeks)); }
  get tradeTeams() { return this.memo('tradeTeams', () => tradeSummaries(this.d, this.trades)); }
  get tradeNet() { return this.memo('tradeNet', () => tradeMatrix(this.d, this.trades)); }
  get claims() { return this.memo('claims', () => analyzeClaims(this.d, this.weeks, this.decisions.weeks)); }
  get faab() { return this.memo('faab', () => faabSummaries(this.d, this.claims)); }
  get wars() { return this.memo('wars', () => biddingWars(this.claims)); }
  get gotAway() { return this.memo('gotAway', () => oneThatGotAway(this.d, this.weeks)); }
  get positions() { return this.memo('positions', () => positionPoints(this.d, this.starts)); }
  get flex() { return this.memo('flex', () => flexStarts(this.d, this.weeks)); }
  get flexTeams() { return this.memo('flexTeams', () => teamFlex(this.d, this.flex)); }
  get flexPositions() { return this.memo('flexPositions', () => flexByPosition(this.flex)); }
  get exposure() { return this.memo('exposure', () => nflExposure(this.d, this.starts)); }
  get stacks() { return this.memo('stacks', () => qbStacks(this.d, this.weeks)); }
  get nemeses() { return this.memo('nemeses', () => nemeses(this.d, this.weeks)); }
  get awards() { return this.memo('awards', () => weeklyAwards(this.d, this.weeks, this.lineups)); }
  get ranks() { return this.memo('ranks', () => rankByWeek(this.d, this.weeks)); }
  get projRows() { return this.memo('projRows', () => (this.proj ? projectionRows(this.d, this.proj, this.weeks) : [])); }
  get projTeams() { return this.memo('projTeams', () => (this.proj ? teamProjections(this.d, this.projRows, this.weeks) : [])); }
}
