import { describe, expect, it } from 'vitest';
import { canFill, optimalLineup, type Candidate } from './lineup';

const c = (id: string, pos: string | string[], points: number): Candidate => ({
  id, points, positions: Array.isArray(pos) ? pos : [pos],
});

describe('canFill', () => {
  it('handles flex variants', () => {
    expect(canFill('FLEX', ['RB'])).toBe(true);
    expect(canFill('FLEX', ['QB'])).toBe(false);
    expect(canFill('SUPER_FLEX', ['QB'])).toBe(true);
    expect(canFill('REC_FLEX', ['RB'])).toBe(false);
    expect(canFill('WRRB_FLEX', ['RB'])).toBe(true);
  });
});

describe('optimalLineup', () => {
  it('fills flex with the best leftover', () => {
    const r = optimalLineup(['QB', 'RB', 'WR', 'FLEX'], [
      c('q', 'QB', 20), c('r1', 'RB', 15), c('r2', 'RB', 12), c('w1', 'WR', 10), c('w2', 'WR', 14),
    ]);
    // RB r1, WR w2 locked; FLEX takes best of r2(12)/w1(10)
    expect(r.total).toBe(20 + 15 + 14 + 12);
    expect(r.assignment).toEqual(['q', 'r1', 'w2', 'r2']);
  });

  it('beats greedy on overlapping non-nested flex slots', () => {
    // REC_FLEX {WR,TE} and WRRB_FLEX {WR,RB} overlap on WR; greedy by slot order can pick wrong.
    const slots = ['REC_FLEX', 'WRRB_FLEX'];
    const pool = [c('w', 'WR', 20), c('t', 'TE', 5), c('r', 'RB', 18)];
    const r = optimalLineup(slots, pool);
    // best: WR(20) in WRRB_FLEX? then REC_FLEX gets TE(5) => 25; or WR in REC, RB in WRRB => 38
    expect(r.total).toBe(38);
  });

  it('uses super flex for a second QB', () => {
    const r = optimalLineup(['QB', 'SUPER_FLEX'], [c('a', 'QB', 25), c('b', 'QB', 22), c('r', 'RB', 10)]);
    expect(r.total).toBe(47);
  });

  it('leaves a slot empty when nobody is eligible and prefers real players over empties', () => {
    const r = optimalLineup(['QB', 'K'], [c('q', 'QB', 12)]);
    expect(r.assignment).toEqual(['q', null]);
    expect(r.total).toBe(12);
    // negative-scoring defense still beats an empty slot
    const d = optimalLineup(['DEF'], [c('d', 'DEF', -2)]);
    expect(d.assignment).toEqual(['d']);
    expect(d.total).toBe(-2);
  });

  it('respects multi-position eligibility', () => {
    const r = optimalLineup(['TE', 'WR'], [c('x', ['WR', 'TE'], 9), c('t', 'TE', 3), c('w', 'WR', 1)]);
    expect(r.total).toBe(12); // x at WR, t at TE beats x at TE, w at WR (10)
  });
});
