// A deterministic, synthetic Sleeper league. It emits raw Sleeper-shaped responses, so it exercises
// the exact same normalization code as a real league. Used for tests, screenshots and the demo button.
import type { PlayerInfo } from '../api/sleeper';
import type {
  SleeperBracketMatch, SleeperDraft, SleeperDraftPick, SleeperLeague, SleeperMatchup,
  SleeperRoster, SleeperTransaction, SleeperUser,
} from '../api/types';
import { optimalLineup } from '../analytics/lineup';
import type { Source } from './loadSeason';
import type { Projections } from './model';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NFL = ['ARI','ATL','BAL','BUF','CAR','CHI','CIN','CLE','DAL','DEN','DET','GB','HOU','IND','JAX','KC','LV','LAC','LAR','MIA','MIN','NE','NO','NYG','NYJ','PHI','PIT','SF','SEA','TB','TEN','WAS'];
const TEAM_NAMES = ['Gridiron Gurus','Blitz Brigade','Dynasty Dads','Waiver Wolves','Fourth & Long','Hail Mary Heroes','Bench Warmers','Trade Machines','Sunday Scaries','Red Zone Rebels','Pocket Aces','Flex Appeal'];
const MANAGERS = ['alex','bri','casey','dev','elliot','fran','gus','hana','ivan','jo','kai','lena'];
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'];
const ROSTER_POSITIONS = [...SLOTS, 'BN', 'BN', 'BN', 'BN', 'BN', 'BN', 'IR'];
const TEAMS = 12;
const ROUNDS = 15;
const REG_WEEKS = 14;
const FINAL_WEEK = 16;

interface DemoPlayer extends PlayerInfo { skill: number; bye: number }
interface Gen {
  league: SleeperLeague; users: SleeperUser[]; rosters: SleeperRoster[]; draft: SleeperDraft;
  picks: SleeperDraftPick[]; matchups: Map<number, SleeperMatchup[]>; txns: Map<number, SleeperTransaction[]>;
  winners: SleeperBracketMatch[]; players: Record<string, DemoPlayer>; weekly: Map<number, Map<string, number>>;
}

function makePlayers(r: () => number): Record<string, DemoPlayer> {
  const out: Record<string, DemoPlayer> = {};
  const add = (pos: string, n: number, lo: number, hi: number, names: string) => {
    for (let i = 0; i < n; i++) {
      const id = pos === 'DEF' ? NFL[i] : String(1000 + Object.keys(out).length);
      const skill = hi - (hi - lo) * Math.pow(i / n, 0.8) + (r() - 0.5) * 1.5;
      const team = pos === 'DEF' ? NFL[i] : NFL[Math.floor(r() * NFL.length)];
      out[id] = {
        id, name: pos === 'DEF' ? `${team} D/ST` : `${names} ${String.fromCharCode(65 + (i % 26))}${i + 1}`,
        pos, positions: [pos], team, age: 21 + Math.floor(r() * 14), exp: Math.floor(r() * 10),
        skill: Math.max(2, skill), bye: 5 + Math.floor(r() * 9),
      };
    }
  };
  add('QB', 30, 11, 25, 'Quinn');
  add('RB', 70, 3, 19, 'Rudy');
  add('WR', 90, 3, 18, 'Wes');
  add('TE', 30, 3, 13, 'Tate');
  add('K', 20, 6, 10, 'Kip');
  add('DEF', 32, 4, 11, 'Def');
  return out;
}

const projCache = new Map<string, Projections>();

/** Dynasty demo: one shared player pool, rosters carried over from last season, and a short rookie draft. */
interface Dynasty { players: Record<string, DemoPlayer>; carry: string[][] | null }
const ROOKIE_ROUNDS = 3;

function generate(seed: number, season: string, prevId: string | null, leagueId: string, dyn?: Dynasty): Gen {
  const r = rng(seed);
  const players = dyn ? dyn.players : makePlayers(r);
  const ids = Object.keys(players);
  const owners = MANAGERS.map((m, i) => ({ id: `u${i + 1}`, name: m, team: TEAM_NAMES[i], iq: 0.7 + 0.3 * rng(i * 77 + 3)() }));
  const users: SleeperUser[] = owners.map((o) => ({ user_id: o.id, display_name: o.name, avatar: null, metadata: { team_name: o.team } }));

  // ---- draft (snake) ----
  const repl: Record<string, number> = { QB: 14, RB: 8, WR: 8, TE: 6, K: 7, DEF: 6 };
  const adp = ids.map((id) => ({ id, v: players[id].skill - repl[players[id].pos] * 0.55 })).sort((a, b) => b.v - a.v).map((x) => x.id);
  const owned = new Map<string, number>();
  const rosterPlayers: string[][] = Array.from({ length: TEAMS }, () => []);
  const rounds = dyn?.carry ? ROOKIE_ROUNDS : ROUNDS;
  if (dyn?.carry) {
    // Offseason: each team keeps its roster but quietly cuts its three weakest skill players to make room for rookies.
    dyn.carry.forEach((prev, i) => {
      const cut = new Set(prev.filter((id) => !['K', 'DEF', 'QB'].includes(players[id].pos)).sort((a, b) => players[a].skill - players[b].skill).slice(0, 3));
      for (const id of prev) if (!cut.has(id)) { rosterPlayers[i].push(id); owned.set(id, i + 1); }
    });
  }
  const picks: SleeperDraftPick[] = [];
  const caps: Record<string, number> = { QB: 3, RB: 7, WR: 7, TE: 3, K: 1, DEF: 1 };
  for (let round = 1; round <= rounds; round++) {
    for (let s = 0; s < TEAMS; s++) {
      const slot = round % 2 ? s : TEAMS - 1 - s;
      const have = rosterPlayers[slot];
      const noisy = adp.filter((id) => !owned.has(id)).slice(0, 14).map((id) => ({ id, v: r() * 0.9 + (adp.indexOf(id) / 14) * -0.2 })).sort((a, b) => b.v - a.v);
      const need = round >= 14 ? (['K', 'DEF'] as const).find((p) => !have.some((x) => players[x].pos === p)) : undefined;
      const forced = need ? adp.find((id) => !owned.has(id) && players[id].pos === need) : undefined;
      const choice = forced ?? noisy.find(({ id }) => {
        const pos = players[id].pos;
        if (have.filter((x) => players[x].pos === pos).length >= caps[pos]) return false;
        if ((pos === 'K' || pos === 'DEF') && round < 12) return false;
        return true;
      })?.id ?? adp.find((id) => !owned.has(id) && !((players[id].pos === 'K' || players[id].pos === 'DEF') && round < 12))!;
      owned.set(choice, slot + 1);
      have.push(choice);
      picks.push({
        round, pick_no: (round - 1) * TEAMS + s + 1, draft_slot: slot + 1, roster_id: slot + 1, picked_by: owners[slot].id,
        player_id: choice, is_keeper: null,
        metadata: { first_name: players[choice].name.split(' ')[0], last_name: players[choice].name.split(' ').slice(1).join(' '), position: players[choice].pos, team: players[choice].team },
      });
    }
  }
  const draft: SleeperDraft = {
    draft_id: `${leagueId}-draft`, type: 'snake', status: 'complete', season,
    settings: { rounds, teams: TEAMS }, draft_order: null,
    slot_to_roster_id: Object.fromEntries(Array.from({ length: TEAMS }, (_, i) => [String(i + 1), i + 1])),
  };

  // ---- weekly scoring model ----
  const weekly = new Map<number, Map<string, number>>();
  const projections = new Map<number, Map<string, number>>();
  for (let w = 1; w <= FINAL_WEEK; w++) {
    const m = new Map<string, number>();
    const pm = new Map<string, number>();
    for (const id of ids) {
      const p = players[id];
      const form = 0.35 + (r() + r() + r()) / 3 * 1.3; // roughly 0.35..1.65
      const boom = r() < 0.07 ? 1.8 : 1;
      const out = w === p.bye || (p.pos !== 'DEF' && r() < 0.03);
      m.set(id, out ? 0 : Math.round(p.skill * form * boom * 10) / 10);
      pm.set(id, w === p.bye ? 0 : Math.round(p.skill * (0.9 + r() * 0.2) * 10) / 10);
    }
    weekly.set(w, m);
    projections.set(w, pm);
  }
  projCache.set(leagueId, projections);

  // ---- schedule (circle method) ----
  const order = Array.from({ length: TEAMS }, (_, i) => i + 1);
  const pairingsFor = (round: number): [number, number][] => {
    const rot = [order[0], ...order.slice(1).map((_, i) => order[1 + ((i + round) % (TEAMS - 1))])];
    return Array.from({ length: TEAMS / 2 }, (_, i) => [rot[i], rot[TEAMS - 1 - i]] as [number, number]);
  };

  // ---- season simulation ----
  let clock = 1_700_000_000_000;
  let txnN = 0;
  const txns = new Map<number, SleeperTransaction[]>();
  const pushTxn = (t: Partial<SleeperTransaction> & Pick<SleeperTransaction, 'type' | 'status' | 'leg' | 'roster_ids'>) => {
    const full: SleeperTransaction = {
      transaction_id: `${leagueId}-t${++txnN}`, created: (clock += 3_600_000), adds: null, drops: null, draft_picks: [],
      waiver_budget: [], settings: null, creator: owners[t.roster_ids[0] - 1].id, consenter_ids: t.roster_ids, ...t,
    };
    txns.set(t.leg, [...(txns.get(t.leg) ?? []), full]);
  };
  const budget = new Array(TEAMS).fill(100);
  const wins = new Array(TEAMS).fill(0);
  const pf = new Array(TEAMS).fill(0);
  const pa = new Array(TEAMS).fill(0);
  const ppts = new Array(TEAMS).fill(0);
  const ties = new Array(TEAMS).fill(0);
  const moves = new Array(TEAMS).fill(0);
  const matchups = new Map<number, SleeperMatchup[]>();
  const avg = (id: string, w: number) => {
    let s = 0, n = 0;
    for (let k = Math.max(1, w - 4); k < w; k++) { s += weekly.get(k)!.get(id) ?? 0; n++; }
    return n ? s / n : players[id].skill;
  };
  const rosterOf = (rid: number) => rosterPlayers[rid - 1];
  const freeAgents = () => ids.filter((id) => !owned.has(id));
  let lastLineups: string[][] = [];
  let bracket: SleeperBracketMatch[] = [];
  let seeds: number[] = [];
  let finalWinner = 0;
  const finalLoser = { v: 0 };

  for (let w = 1; w <= FINAL_WEEK; w++) {
    // waivers / free agents (from week 2)
    if (w >= 2 && w <= 13) {
      const targets = freeAgents().sort((a, b) => avg(b, w) - avg(a, w)).slice(0, 3 + Math.floor(r() * 3));
      for (const pid of targets) {
        const bidders = owners.map((_, i) => i + 1).filter(() => r() < 0.28);
        if (!bidders.length) continue;
        const bids = bidders.map((rid) => ({ rid, bid: Math.min(budget[rid - 1], Math.floor(r() * 25 * (avg(pid, w) / 8))) }));
        bids.sort((a, b) => b.bid - a.bid);
        const dropFor = (rid: number) => rosterOf(rid).filter((x) => !['K', 'DEF', 'QB'].includes(players[x].pos) || rosterOf(rid).filter((y) => players[y].pos === players[x].pos).length > 1)
          .sort((a, b) => avg(a, w) - avg(b, w))[0];
        const [win, ...lose] = bids;
        const wd = dropFor(win.rid);
        pushTxn({ type: 'waiver', status: 'complete', leg: w, roster_ids: [win.rid], adds: { [pid]: win.rid }, drops: wd ? { [wd]: win.rid } : null, settings: { waiver_bid: win.bid, seq: 0 } });
        budget[win.rid - 1] -= win.bid; moves[win.rid - 1]++;
        if (wd) { rosterOf(win.rid).splice(rosterOf(win.rid).indexOf(wd), 1); owned.delete(wd); }
        rosterOf(win.rid).push(pid); owned.set(pid, win.rid);
        for (const l of lose) {
          const ld = dropFor(l.rid);
          pushTxn({ type: 'waiver', status: 'failed', leg: w, roster_ids: [l.rid], adds: { [pid]: l.rid }, drops: ld ? { [ld]: l.rid } : null, settings: { waiver_bid: l.bid, seq: 0 } });
        }
      }
      // a free-agent pickup
      if (r() < 0.6) {
        const rid = 1 + Math.floor(r() * TEAMS);
        const fa = freeAgents().sort((a, b) => avg(b, w) - avg(a, w))[Math.floor(r() * 6)];
        const d = rosterOf(rid).sort((a, b) => avg(a, w) - avg(b, w)).find((x) => players[x].pos !== 'K' && players[x].pos !== 'DEF');
        if (fa && d) {
          pushTxn({ type: 'free_agent', status: 'complete', leg: w, roster_ids: [rid], adds: { [fa]: rid }, drops: { [d]: rid } });
          rosterOf(rid).splice(rosterOf(rid).indexOf(d), 1); owned.delete(d); rosterOf(rid).push(fa); owned.set(fa, rid); moves[rid - 1]++;
        }
      }
    }
    // trades
    if ([3, 4, 5, 6, 8, 9, 10, 12].includes(w) || (w === 7 && r() < 0.5)) {
      const a = 1 + Math.floor(r() * TEAMS);
      let b = 1 + Math.floor(r() * TEAMS);
      if (b === a) b = (a % TEAMS) + 1;
      const pa_ = rosterOf(a).filter((x) => ['RB', 'WR'].includes(players[x].pos));
      const pb_ = rosterOf(b).filter((x) => ['RB', 'WR'].includes(players[x].pos));
      const give = pa_[Math.floor(r() * pa_.length)];
      const get = pb_[Math.floor(r() * pb_.length)];
      if (give && get) {
        const kind = (a + w) % 4; // 0: player for FAAB only, 1: swap plus FAAB, otherwise a plain swap (sometimes with a pick)
        if (kind === 0) {
          const amount = Math.min(budget[b - 1], 8 + ((a * 7 + w) % 15));
          pushTxn({ type: 'trade', status: 'complete', leg: w, roster_ids: [a, b], adds: { [give]: b }, drops: { [give]: a }, waiver_budget: [{ sender: b, receiver: a, amount }] });
          budget[b - 1] -= amount; budget[a - 1] += amount;
          rosterOf(a).splice(rosterOf(a).indexOf(give), 1); rosterOf(b).push(give);
          owned.set(give, b);
        } else {
          const pickSwap = kind !== 1 && r() < 0.4 ? [{ season, round: 2, roster_id: a, previous_owner_id: a, owner_id: b }] : [];
          const amount = kind === 1 ? Math.min(budget[a - 1], 5 + ((b * 3 + w) % 10)) : 0;
          pushTxn({ type: 'trade', status: 'complete', leg: w, roster_ids: [a, b], adds: { [give]: b, [get]: a }, drops: { [give]: a, [get]: b }, draft_picks: pickSwap, waiver_budget: amount ? [{ sender: a, receiver: b, amount }] : [] });
          if (amount) { budget[a - 1] -= amount; budget[b - 1] += amount; }
          rosterOf(a)[rosterOf(a).indexOf(give)] = get; rosterOf(b)[rosterOf(b).indexOf(get)] = give;
          owned.set(give, b); owned.set(get, a);
        }
      }
    }

    // matchups for the week
    let pairs: [number, number][];
    if (w <= REG_WEEKS) pairs = pairingsFor(w - 1);
    else {
      if (w === REG_WEEKS + 1) {
        seeds = owners.map((_, i) => i + 1).sort((x, y) => wins[y - 1] + ties[y - 1] / 2 - (wins[x - 1] + ties[x - 1] / 2) || pf[y - 1] - pf[x - 1]);
      }
      pairs = [];
      const rest = seeds.slice();
      if (w === REG_WEEKS + 1) {
        pairs.push([seeds[0], seeds[3]], [seeds[1], seeds[2]]);
        const others = seeds.slice(4);
        for (let i = 0; i < others.length; i += 2) pairs.push([others[i], others[i + 1]]);
      } else if (w === REG_WEEKS + 2) {
        const sf = matchups.get(REG_WEEKS + 1)!;
        const winner = (x: number, y: number) => (sf.find((m) => m.roster_id === x)!.points >= sf.find((m) => m.roster_id === y)!.points ? [x, y] : [y, x]);
        const [w1, l1] = winner(seeds[0], seeds[3]);
        const [w2, l2] = winner(seeds[1], seeds[2]);
        pairs.push([w1, w2], [l1, l2]);
        const others = seeds.slice(4);
        for (let i = 0; i < others.length; i += 2) pairs.push([others[i], others[i + 1]]);
        bracket = [
          { r: 1, m: 1, t1: seeds[0], t2: seeds[3], w: w1, l: l1 },
          { r: 1, m: 2, t1: seeds[1], t2: seeds[2], w: w2, l: l2 },
          { r: 2, m: 3, t1: { w: 1 }, t2: { w: 2 }, w: null, l: null, p: 1 },
          { r: 2, m: 4, t1: { l: 1 }, t2: { l: 2 }, w: null, l: null, p: 3 },
        ];
      } else pairs = rest.reduce<[number, number][]>((acc, x, i) => (i % 2 ? acc : [...acc, [x, rest[i + 1]]]), []);
    }
    const rows: SleeperMatchup[] = [];
    const lineups: string[][] = [];
    pairs.forEach(([x, y], mi) => {
      for (const rid of [x, y]) {
        const pool = rosterOf(rid).map((id) => ({ id, positions: [players[id].pos], points: avg(id, w) * (1 + (r() - 0.5) * (1.6 - owners[rid - 1].iq * 1.2)) * (w === players[id].bye ? 0 : 1) }));
        const opt = optimalLineup(SLOTS, pool);
        const starters = opt.assignment.map((id) => id ?? '0');
        const pts = weekly.get(w)!;
        const playersPoints: Record<string, number> = {};
        for (const id of rosterOf(rid)) playersPoints[id] = pts.get(id) ?? 0;
        const startersPoints = starters.map((id) => (id === '0' ? 0 : playersPoints[id]));
        const total = Math.round(startersPoints.reduce((a, b) => a + b, 0) * 100) / 100;
        const best = optimalLineup(SLOTS, rosterOf(rid).map((id) => ({ id, positions: [players[id].pos], points: playersPoints[id] }))).total;
        if (w <= REG_WEEKS) ppts[rid - 1] += best;
        rows.push({ roster_id: rid, matchup_id: mi + 1, points: total, starters, starters_points: startersPoints, players: [...rosterOf(rid)], players_points: playersPoints });
        lineups[rid - 1] = starters;
      }
    });
    rows.sort((a, b) => a.roster_id - b.roster_id);
    matchups.set(w, rows);
    lastLineups = lineups;
    if (w <= REG_WEEKS) {
      for (const [x, y] of pairs) {
        const px = rows.find((m) => m.roster_id === x)!.points, py = rows.find((m) => m.roster_id === y)!.points;
        pf[x - 1] += px; pf[y - 1] += py; pa[x - 1] += py; pa[y - 1] += px;
        if (px > py) wins[x - 1]++; else if (py > px) wins[y - 1]++; else { ties[x - 1]++; ties[y - 1]++; }
      }
    }
    if (w === REG_WEEKS + 2) {
      const [x, y] = pairs[0];
      const px = rows.find((m) => m.roster_id === x)!.points, py = rows.find((m) => m.roster_id === y)!.points;
      finalWinner = px >= py ? x : y; finalLoser.v = px >= py ? y : x;
      const [tx, ty] = pairs[1];
      const ptx = rows.find((m) => m.roster_id === tx)!.points, pty = rows.find((m) => m.roster_id === ty)!.points;
      bracket[2] = { ...bracket[2], w: finalWinner, l: finalLoser.v };
      bracket[3] = { ...bracket[3], w: ptx >= pty ? tx : ty, l: ptx >= pty ? ty : tx };
    }
  }

  const rosters: SleeperRoster[] = owners.map((o, i) => ({
    roster_id: i + 1, owner_id: o.id, players: [...rosterPlayers[i]], starters: lastLineups[i] ?? [], reserve: [],
    settings: {
      wins: wins[i], losses: REG_WEEKS - wins[i] - ties[i], ties: ties[i], fpts: Math.floor(pf[i]), fpts_decimal: Math.round((pf[i] % 1) * 100),
      fpts_against: Math.floor(pa[i]), ppts: Math.floor(ppts[i]), waiver_budget_used: 100 - budget[i], total_moves: moves[i],
    },
  }));
  const league: SleeperLeague = {
    league_id: leagueId, name: 'Demo League', season, status: 'complete', sport: 'nfl', draft_id: draft.draft_id, previous_league_id: prevId,
    total_rosters: TEAMS, avatar: null, roster_positions: ROSTER_POSITIONS,
    scoring_settings: { pass_yd: 0.04, pass_td: 4, rec: 1, rec_yd: 0.1, rec_td: 6, rush_yd: 0.1, rush_td: 6 },
    settings: { playoff_week_start: REG_WEEKS + 1, last_scored_leg: FINAL_WEEK, leg: FINAL_WEEK, waiver_budget: 100, type: dyn ? 2 : 0, num_teams: TEAMS, playoff_teams: 4 },
  };
  return { league, users, rosters, draft, picks, matchups, txns, winners: bracket, players, weekly };
}

const SEASONS: Record<string, { seed: number; season: string; prev: string | null; dynasty?: boolean }> = {
  demo: { seed: 2025, season: '2025', prev: 'demo-2024' },
  'demo-2024': { seed: 2024, season: '2024', prev: 'demo-2023' },
  'demo-2023': { seed: 2023, season: '2023', prev: null },
  // A dynasty version of the same league (open it with ?league=demo-dynasty).
  'demo-dynasty': { seed: 3025, season: '2025', prev: 'demo-dynasty-2024', dynasty: true },
  'demo-dynasty-2024': { seed: 3024, season: '2024', prev: 'demo-dynasty-2023', dynasty: true },
  'demo-dynasty-2023': { seed: 3023, season: '2023', prev: null, dynasty: true },
};
let dynastyPlayers: Record<string, DemoPlayer> | null = null;
const cache = new Map<string, Gen>();
function get(id: string): Gen | null {
  const cfg = SEASONS[id];
  if (!cfg) return null;
  if (!cache.has(id)) {
    let dyn: Dynasty | undefined;
    if (cfg.dynasty) {
      dynastyPlayers ??= makePlayers(rng(777));
      const before = cfg.prev ? get(cfg.prev) : null;
      dyn = { players: dynastyPlayers, carry: before ? before.rosters.map((x) => x.players ?? []) : null };
    }
    cache.set(id, generate(cfg.seed, cfg.season, cfg.prev, id, dyn));
  }
  return cache.get(id)!;
}

export const DEMO_LEAGUE_ID = 'demo';

export const demoSource: Source = {
  league: async (id) => get(id)?.league ?? null,
  users: async (id) => get(id)?.users ?? null,
  rosters: async (id) => get(id)?.rosters ?? null,
  matchups: async (id, w) => get(id)?.matchups.get(w) ?? [],
  transactions: async (id, w) => get(id)?.txns.get(w) ?? [],
  winnersBracket: async (id) => get(id)?.winners ?? [],
  losersBracket: async () => [],
  // The loader asks by draft_id ("<league>-draft"), as it does with the real API.
  draft: async (id) => get(id.replace(/-draft$/, ''))?.draft ?? null,
  draftPicks: async (id) => get(id.replace(/-draft$/, ''))?.picks ?? null,
};

export function demoPlayers(leagueId: string = DEMO_LEAGUE_ID): Record<string, PlayerInfo> {
  return (get(leagueId) ?? get(DEMO_LEAGUE_ID))!.players;
}

export function demoProjections(leagueId: string): Projections | null {
  get(leagueId);
  return projCache.get(leagueId) ?? null;
}
