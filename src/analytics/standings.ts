import type { SeasonData, TeamWeek } from '../data/model';
import { mean, std, sum, zscores } from './util';

/** One game from a team's point of view. */
export interface GameRef {
  week: number;
  opp: number;
  pts: number;
  oppPts: number;
  result: 'W' | 'L' | 'T';
}

export interface TeamStanding {
  rosterId: number;
  w: number; l: number; t: number;
  games: number;
  pf: number; pa: number;
  avg: number;
  /** All-play: share of other teams outscored each week, summed ("expected wins"). */
  expW: number;
  apW: number; apL: number; apT: number;
  /** Actual wins (ties = 0.5) minus expected wins. Positive = lucky. */
  luck: number;
  medianW: number; medianL: number;
  closeW: number; closeL: number;
  blowW: number; blowL: number;
  /** The games behind the close / blowout records, in week order (a 0-point margin is listed as a tie). */
  closeGames: GameRef[];
  blowouts: GameRef[];
  streak: string; // e.g. "W3"
  longestWin: number; longestLoss: number;
  highLoss: number | null;
  lowWin: number | null;
  oppAvg: number;
  sd: number;
  weekly: { week: number; pts: number; opp: number | null; result: 'W' | 'L' | 'T' | null; exp: number; rank: number }[];
}

export const CLOSE_MARGIN = 5;
export const BLOWOUT_MARGIN = 30;

export function medianOf(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function computeStandings(d: SeasonData, weeks: number[]): TeamStanding[] {
  const out = new Map<number, TeamStanding>();
  for (const t of d.teams) {
    out.set(t.rosterId, {
      rosterId: t.rosterId, w: 0, l: 0, t: 0, games: 0, pf: 0, pa: 0, avg: 0, expW: 0, apW: 0, apL: 0, apT: 0,
      luck: 0, medianW: 0, medianL: 0, closeW: 0, closeL: 0, blowW: 0, blowL: 0, closeGames: [], blowouts: [], streak: '–',
      longestWin: 0, longestLoss: 0, highLoss: null, lowWin: null, oppAvg: 0, sd: 0, weekly: [],
    });
  }
  const run = new Map<number, { cur: string; len: number }>();
  for (const w of weeks) {
    const rows = d.byWeek.get(w) ?? [];
    const scores = rows.map((r) => r.points);
    const med = medianOf(scores);
    const ranked = [...rows].sort((a, b) => b.points - a.points);
    for (const r of rows) {
      const s = out.get(r.rosterId);
      if (!s) continue;
      const others = rows.filter((x) => x.rosterId !== r.rosterId);
      const win = others.filter((x) => r.points > x.points).length;
      const tie = others.filter((x) => r.points === x.points).length;
      const exp = others.length ? (win + tie / 2) / others.length : 0;
      s.expW += exp;
      s.apW += win; s.apT += tie; s.apL += others.length - win - tie;
      if (r.points > med) s.medianW++; else if (r.points < med) s.medianL++;
      s.pf += r.points;
      let result: 'W' | 'L' | 'T' | null = null;
      if (r.opponent != null && r.oppPoints != null) {
        const diff = r.points - r.oppPoints;
        result = diff > 0 ? 'W' : diff < 0 ? 'L' : 'T';
        s.games++;
        s.pa += r.oppPoints;
        if (result === 'W') { s.w++; s.lowWin = s.lowWin == null ? r.points : Math.min(s.lowWin, r.points); }
        else if (result === 'L') { s.l++; s.highLoss = s.highLoss == null ? r.points : Math.max(s.highLoss, r.points); }
        else s.t++;
        const game: GameRef = { week: w, opp: r.opponent, pts: r.points, oppPts: r.oppPoints, result };
        if (Math.abs(diff) <= CLOSE_MARGIN) { s.closeGames.push(game); if (diff > 0) s.closeW++; else if (diff < 0) s.closeL++; }
        if (Math.abs(diff) >= BLOWOUT_MARGIN) { s.blowouts.push(game); if (diff > 0) s.blowW++; else s.blowL++; }
        const st = run.get(r.rosterId);
        if (result !== 'T') {
          if (st && st.cur === result) st.len++;
          else run.set(r.rosterId, { cur: result, len: 1 });
          const now = run.get(r.rosterId)!;
          if (result === 'W') s.longestWin = Math.max(s.longestWin, now.len);
          else s.longestLoss = Math.max(s.longestLoss, now.len);
        } else run.delete(r.rosterId);
      }
      s.weekly.push({ week: w, pts: r.points, opp: r.opponent, result, exp, rank: ranked.findIndex((x) => x.rosterId === r.rosterId) + 1 });
    }
  }
  for (const s of out.values()) {
    const n = s.weekly.length;
    s.avg = n ? s.pf / n : 0;
    s.sd = std(s.weekly.map((x) => x.pts));
    s.oppAvg = s.games ? s.pa / s.games : 0;
    s.luck = s.w + s.t / 2 - (s.expW * s.games) / Math.max(1, n);
    const st = run.get(s.rosterId);
    s.streak = st ? `${st.cur}${st.len}` : '–';
  }
  return [...out.values()];
}

/** Sleeper-style standings order: wins (ties half), then points for. */
export function sortStandings<T extends { w: number; t: number; pf: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.w + b.t / 2 - (a.w + a.t / 2) || b.pf - a.pf);
}

/** matrix[a][b] = wins (ties half) team `a` would have if it played team `b`'s schedule. */
export function scheduleSwap(d: SeasonData, weeks: number[]): { ids: number[]; wins: number[][]; games: number } {
  const ids = d.teams.map((t) => t.rosterId);
  const wins = ids.map(() => ids.map(() => 0));
  let games = 0;
  for (const w of weeks) {
    const rows = d.byWeek.get(w) ?? [];
    const by = new Map<number, TeamWeek>(rows.map((r) => [r.rosterId, r]));
    if (rows.every((r) => r.opponent == null)) continue;
    games++;
    ids.forEach((a, ai) => {
      const ra = by.get(a);
      if (!ra) return;
      ids.forEach((b, bi) => {
        const rb = by.get(b);
        if (!rb) return;
        // Playing b's schedule: face b's opponent; if that is `a` itself, face b instead.
        const oppId = rb.opponent === a ? b : rb.opponent;
        const opp = oppId != null ? by.get(oppId) : undefined;
        const oppPts = a === b ? rb.oppPoints : opp?.points;
        if (oppPts == null) return;
        wins[ai][bi] += ra.points > oppPts ? 1 : ra.points === oppPts ? 0.5 : 0;
      });
    });
  }
  return { ids, wins, games };
}

export interface ScheduleLuckRow {
  rosterId: number;
  /** Wins with their own schedule. */
  actual: number;
  /** Average wins across every *other* team's schedule. */
  avgOther: number;
  best: number;
  /** Teams whose schedule would give this team its best record (ties give several). */
  bestIds: number[];
  worst: number;
  worstIds: number[];
  /** actual - avgOther: positive = this team's schedule was kinder than average. */
  luck: number;
}

/** Best/worst record each team would have had on another team's schedule, and whose schedule that was. */
export function scheduleLuck(sw: ReturnType<typeof scheduleSwap>): ScheduleLuckRow[] {
  return sw.ids.flatMap((id, i) => {
    const others = sw.ids.map((other, j) => ({ other, wins: sw.wins[i][j] })).filter((_, j) => j !== i);
    if (!others.length) return [];
    const best = Math.max(...others.map((o) => o.wins));
    const worst = Math.min(...others.map((o) => o.wins));
    return [{
      rosterId: id,
      actual: sw.wins[i][i],
      avgOther: mean(others.map((o) => o.wins)),
      best,
      bestIds: others.filter((o) => o.wins === best).map((o) => o.other),
      worst,
      worstIds: others.filter((o) => o.wins === worst).map((o) => o.other),
      luck: sw.wins[i][i] - mean(others.map((o) => o.wins)),
    }];
  });
}

export interface PowerRank {
  rosterId: number;
  score: number;
  rank: number;
  form: number;
}

/** Blend of season scoring, all-play strength and the last 3 weeks. 0-100 scale. */
export function powerRankings(standings: TeamStanding[]): PowerRank[] {
  if (!standings.length) return [];
  const last3 = standings.map((s) => mean(s.weekly.slice(-3).map((x) => x.pts)));
  const zAvg = zscores(standings.map((s) => s.avg));
  const zAp = zscores(standings.map((s) => (s.weekly.length ? s.expW / s.weekly.length : 0)));
  const zForm = zscores(last3);
  const raw = standings.map((_, i) => 0.4 * zAvg[i] + 0.3 * zAp[i] + 0.3 * zForm[i]);
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  const span = hi - lo || 1;
  return standings
    .map((s, i) => ({ rosterId: s.rosterId, score: ((raw[i] - lo) / span) * 100, form: last3[i], rank: 0 }))
    .sort((a, b) => b.score - a.score)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export const totalOf = (xs: { pts: number }[]) => sum(xs.map((x) => x.pts));
