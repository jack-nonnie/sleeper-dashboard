import { describe, expect, it } from 'vitest';
import { buildAcquisitionIndex } from './acquisition';
import type { SeasonData } from '../data/model';

const base = { picks: [], transactions: [] } as unknown as SeasonData;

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
});
