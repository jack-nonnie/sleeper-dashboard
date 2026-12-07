import { describe, expect, it } from 'vitest';
import { buildAcquisitionIndex, traceOrigins } from './acquisition';
import type { SeasonData } from '../data/model';

const base = { league: { settings: { type: 0 } }, picks: [], transactions: [] } as unknown as SeasonData;

describe('acquisition index', () => {
  it('tracks draft -> drop -> waiver re-add and trades', () => {
    const d = {
      ...base,
      picks: [{ rosterId: 1, playerId: 'A', keeper: false, pickNo: 1 }],
      transactions: [
        { id: 't1', type: 'trade', status: 'complete', leg: 4, created: 1, rosterIds: [1, 2], adds: { A: 2 }, drops: { A: 1 } },
        { id: 't2', type: 'waiver', status: 'complete', leg: 9, created: 2, rosterIds: [1], adds: { A: 1 }, drops: {} },
        { id: 't3', type: 'waiver', status: 'failed', leg: 10, created: 3, rosterIds: [3], adds: { A: 3 }, drops: {} },
      ],
    } as unknown as SeasonData;
    const idx = buildAcquisitionIndex(d);
    expect(idx.sourceAt(1, 'A', 2)).toBe('draft');
    expect(idx.sourceAt(2, 'A', 5)).toBe('trade');
    expect(idx.sourceAt(1, 'A', 8)).toBe('draft'); // still the original draft record until re-added
    expect(idx.sourceAt(1, 'A', 9)).toBe('waiver');
    expect(idx.sourceAt(3, 'A', 11)).toBe('carried'); // failed claims never count
    expect(idx.sourceAt(5, 'Z', 1)).toBe('carried');
  });

  it('dynasty: traces carried-over players to the add that first put them on the roster', () => {
    const pick = (rosterId: number, playerId: string) => ({ rosterId, playerId, keeper: false, pickNo: 1 });
    const txn = (type: string, leg: number, rid: number, pid: string, status = 'complete') =>
      ({ id: `${type}${leg}${pid}`, type, status, leg, created: leg, rosterIds: [rid], adds: { [pid]: rid }, drops: {} });
    const prior = traceOrigins([
      // season 1 (oldest): startup draft, then a waiver claim and a trade
      { picks: [pick(1, 'A'), pick(1, 'B'), pick(2, 'C')] as never, transactions: [txn('waiver', 3, 1, 'W'), txn('trade', 5, 2, 'B'), txn('waiver', 6, 3, 'X', 'failed')] as never },
      // season 2: rookie draft, a free agent add, and roster 1 gets A back
      { picks: [pick(1, 'R')] as never, transactions: [txn('free_agent', 2, 1, 'F'), txn('trade', 4, 1, 'A')] as never },
    ]);
    expect(prior.seasons).toBe(2);
    const d = { league: { settings: { type: 2 } }, picks: [pick(1, 'N')], transactions: [txn('waiver', 7, 1, 'Q')] } as unknown as SeasonData;
    const idx = buildAcquisitionIndex(d, prior);
    expect(idx.sourceAt(1, 'B', 1)).toBe('initial_draft'); // roster 1 drafted B in year 1, then lost him
    expect(idx.sourceAt(2, 'B', 1)).toBe('trade');
    expect(idx.sourceAt(2, 'C', 1)).toBe('initial_draft');
    expect(idx.sourceAt(1, 'W', 1)).toBe('waiver');
    expect(idx.sourceAt(1, 'R', 1)).toBe('rookie_draft');
    expect(idx.sourceAt(1, 'F', 1)).toBe('free_agent');
    expect(idx.sourceAt(1, 'A', 1)).toBe('trade'); // re-acquired later: the latest add counts
    expect(idx.sourceAt(3, 'X', 1)).toBe('carried'); // failed claims never count -> unknown
    expect(idx.sourceAt(1, 'N', 1)).toBe('rookie_draft'); // this season's draft is a rookie draft once history exists
    expect(idx.sourceAt(1, 'Q', 8)).toBe('waiver');
    // a current-season add overrides history only from the week it happens
    expect(idx.sourceAt(1, 'W', 8)).toBe('waiver');
  });

  it('dynasty: the first season of a league has an initial draft; redraft leagues keep "draft"', () => {
    const pick = [{ rosterId: 1, playerId: 'A', keeper: false, pickNo: 1 }];
    const first = { league: { settings: { type: 2 } }, picks: pick, transactions: [] } as unknown as SeasonData;
    expect(buildAcquisitionIndex(first, traceOrigins([])).sourceAt(1, 'A', 1)).toBe('initial_draft');
    expect(buildAcquisitionIndex(first, null).sourceAt(1, 'A', 1)).toBe('draft'); // history not loaded yet
    const redraft = { league: { settings: { type: 0 } }, picks: pick, transactions: [] } as unknown as SeasonData;
    expect(buildAcquisitionIndex(redraft, traceOrigins([])).sourceAt(1, 'A', 1)).toBe('draft');
  });
});
