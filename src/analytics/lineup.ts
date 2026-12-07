/** Which player positions can fill each Sleeper roster slot. */
export const SLOT_POSITIONS: Record<string, string[]> = {
  QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], K: ['K'], DEF: ['DEF'],
  FLEX: ['RB', 'WR', 'TE'],
  SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'],
  REC_FLEX: ['WR', 'TE'],
  WRRB_FLEX: ['WR', 'RB'],
  IDP_FLEX: ['DL', 'LB', 'DB'],
  DL: ['DL'], LB: ['LB'], DB: ['DB'],
};

/** Every position the league's starting slots can hold (a standard league has no DL/LB/DB, for instance). */
export function leaguePositions(slots: string[]): Set<string> {
  const out = new Set<string>();
  for (const s of slots) for (const p of SLOT_POSITIONS[s] ?? [s]) out.add(p);
  return out;
}

/**
 * The position to credit a player with when he filled `slot`. A single-position slot says it outright; a flex
 * slot takes the first of his positions that slot accepts. This keeps two-way players (listed as DB but
 * fantasy-eligible at WR, say) from appearing as a position the league cannot even start.
 */
export function slotPos(slot: string | undefined, info: { pos: string; positions: string[] }): string {
  const allowed = slot ? SLOT_POSITIONS[slot] : undefined;
  if (!allowed) return info.pos;
  if (allowed.length === 1) return allowed[0];
  return [info.pos, ...info.positions].find((p) => allowed.includes(p)) ?? info.pos;
}

export function canFill(slot: string, positions: string[]): boolean {
  const allowed = SLOT_POSITIONS[slot];
  if (!allowed) return positions.includes(slot);
  return positions.some((p) => allowed.includes(p));
}

export interface Candidate {
  id: string;
  points: number;
  positions: string[];
}

export interface OptimalResult {
  total: number;
  /** Player id for each slot (same order as `slots`), or null when nobody eligible. */
  assignment: (string | null)[];
}

const BIG = 1e7;
const DUMMY = 1e4;

/** Min-cost assignment (rows <= cols). Returns the column chosen for each row. */
export function hungarian(cost: number[][]): number[] {
  const n = cost.length;
  const m = cost[0]?.length ?? 0;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(m + 1).fill(0);
  const p = new Array<number>(m + 1).fill(0);
  const way = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(m + 1).fill(Infinity);
    const used = new Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const ans = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) ans[p[j] - 1] = j - 1;
  return ans;
}

/** Best possible lineup for the given slots from the candidate pool (max-weight matching). */
export function optimalLineup(slots: string[], pool: Candidate[]): OptimalResult {
  const n = slots.length;
  if (!n) return { total: 0, assignment: [] };
  // Real players first, then one dummy column per slot so every slot can always be matched.
  const cols = pool.length + n;
  const cost: number[][] = slots.map((slot) => {
    const row = new Array<number>(cols);
    for (let j = 0; j < pool.length; j++) row[j] = canFill(slot, pool[j].positions) ? -pool[j].points : BIG;
    for (let j = pool.length; j < cols; j++) row[j] = DUMMY;
    return row;
  });
  const pick = hungarian(cost);
  let total = 0;
  const assignment = pick.map((j) => {
    if (j < 0 || j >= pool.length) return null;
    total += pool[j].points;
    return pool[j].id;
  });
  return { total, assignment };
}
