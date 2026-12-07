import { playerOf, type SeasonData } from '../data/model';
import { canFill, slotPos, SLOT_POSITIONS } from './lineup';
import { mean, sum } from './util';

/** A lineup slot that more than one position can fill (FLEX, SUPER_FLEX, REC_FLEX, ...). */
export interface FlexSlot {
  /** Index into the lineup's slot order. */
  index: number;
  slot: string;
  /** Readable name, numbered when a league has several slots of the same kind. */
  label: string;
}

export function flexSlots(d: SeasonData): FlexSlot[] {
  const found = d.slots.map((slot, index) => ({ slot, index })).filter((s) => (SLOT_POSITIONS[s.slot]?.length ?? 0) > 1);
  const total = new Map<string, number>();
  for (const f of found) total.set(f.slot, (total.get(f.slot) ?? 0) + 1);
  const seen = new Map<string, number>();
  return found.map((f) => {
    const n = (seen.get(f.slot) ?? 0) + 1;
    seen.set(f.slot, n);
    const name = f.slot.replace(/_/g, ' ');
    return { ...f, label: total.get(f.slot)! > 1 ? `${name} ${n}` : name };
  });
}

/** One team-week's use of one flex slot. */
export interface FlexStart {
  week: number;
  rosterId: number;
  slotIndex: number;
  playerId: string;
  pos: string;
  points: number;
  /** Highest-scoring eligible player who sat on that team's bench that week, if any. */
  altId: string | null;
  altPts: number;
  /** Points a straight swap with that bench player would have added (0 when the start was already the best choice). */
  left: number;
}

export function flexStarts(d: SeasonData, weeks: number[]): FlexStart[] {
  const slots = flexSlots(d);
  if (!slots.length) return [];
  const out: FlexStart[] = [];
  for (const w of weeks) {
    for (const tw of d.byWeek.get(w) ?? []) {
      const started = new Set(tw.starters.filter((id) => id && id !== '0'));
      const bench = tw.players.filter((id) => id && id !== '0' && !started.has(id));
      for (const fs of slots) {
        const id = tw.starters[fs.index];
        if (!id || id === '0') continue;
        const points = tw.startersPoints[fs.index] ?? tw.playersPoints[id] ?? 0;
        let altId: string | null = null;
        let altPts = -Infinity;
        for (const b of bench) {
          if (!canFill(fs.slot, playerOf(d, b).positions)) continue;
          const pts = tw.playersPoints[b] ?? 0;
          if (pts > altPts) { altPts = pts; altId = b; }
        }
        out.push({
          week: w, rosterId: tw.rosterId, slotIndex: fs.index, playerId: id, pos: slotPos(fs.slot, playerOf(d, id)), points,
          altId, altPts: altId ? altPts : 0, left: altId ? Math.max(0, altPts - points) : 0,
        });
      }
    }
  }
  return out;
}

export interface TeamFlex {
  rosterId: number;
  starts: number;
  byPos: Record<string, number>;
  /** Most-used flex position and its share of this team's flex starts. */
  topPos: string | null;
  topShare: number;
  /** Weeks where the flex position differed from the previous week's (same slot). */
  switches: number;
  points: number;
  avgPoints: number;
  left: number;
  /** Share of flex starts where no bench player would have scored more. */
  bestPickRate: number;
}

export function teamFlex(d: SeasonData, rows: FlexStart[]): TeamFlex[] {
  return d.teams.map((t) => {
    const mine = rows.filter((r) => r.rosterId === t.rosterId).sort((a, b) => a.week - b.week || a.slotIndex - b.slotIndex);
    const byPos: Record<string, number> = {};
    for (const r of mine) byPos[r.pos] = (byPos[r.pos] ?? 0) + 1;
    const top = Object.entries(byPos).sort((a, b) => b[1] - a[1])[0];
    let switches = 0;
    const last = new Map<number, string>();
    for (const r of mine) {
      const prev = last.get(r.slotIndex);
      if (prev != null && prev !== r.pos) switches++;
      last.set(r.slotIndex, r.pos);
    }
    return {
      rosterId: t.rosterId, starts: mine.length, byPos,
      topPos: top?.[0] ?? null, topShare: top && mine.length ? top[1] / mine.length : 0,
      switches, points: sum(mine.map((r) => r.points)), avgPoints: mine.length ? mean(mine.map((r) => r.points)) : 0,
      left: sum(mine.map((r) => r.left)),
      bestPickRate: mine.length ? mine.filter((r) => r.left === 0).length / mine.length : 0,
    };
  });
}

export interface PositionFlex {
  pos: string;
  starts: number;
  share: number;
  avgPoints: number;
  /** Average points a bench swap would have added per start at this position. */
  avgLeft: number;
}

export function flexByPosition(rows: FlexStart[]): PositionFlex[] {
  const poss = [...new Set(rows.map((r) => r.pos))];
  return poss
    .map((pos) => {
      const mine = rows.filter((r) => r.pos === pos);
      return { pos, starts: mine.length, share: rows.length ? mine.length / rows.length : 0, avgPoints: mean(mine.map((r) => r.points)), avgLeft: mean(mine.map((r) => r.left)) };
    })
    .sort((a, b) => b.starts - a.starts);
}
