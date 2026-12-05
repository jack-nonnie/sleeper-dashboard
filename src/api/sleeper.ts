import type {
  SleeperBracketMatch, SleeperDraft, SleeperDraftPick, SleeperLeague, SleeperMatchup,
  SleeperNflState, SleeperPlayer, SleeperRoster, SleeperTransaction, SleeperUser,
} from './types';

const BASE = 'https://api.sleeper.app/v1';
// Unofficial (undocumented) host that serves per-week stats and projections.
const BASE_STATS = 'https://api.sleeper.com';

// ---- tiny concurrency limiter so we stay far below Sleeper's ~1000 req/min guidance ----
const MAX_CONCURRENT = 8;
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export class ApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

async function getJson<T>(url: string, retries = 2): Promise<T | null> {
  return slot(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url);
        if (res.status === 404) return null;
        if (res.status === 429 || res.status >= 500) throw new ApiError(`HTTP ${res.status}`, res.status);
        if (!res.ok) throw new ApiError(`HTTP ${res.status} for ${url}`, res.status);
        const text = await res.text();
        if (!text || text === 'null') return null;
        return JSON.parse(text) as T;
      } catch (e) {
        if (attempt >= retries) {
          if (e instanceof ApiError) throw e;
          throw new ApiError(`Network error fetching ${url}. Is api.sleeper.app reachable?`);
        }
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  });
}

export const sleeper = {
  state: () => getJson<SleeperNflState>(`${BASE}/state/nfl`),
  user: (nameOrId: string) => getJson<SleeperUser>(`${BASE}/user/${encodeURIComponent(nameOrId)}`),
  userLeagues: (userId: string, season: string) =>
    getJson<SleeperLeague[]>(`${BASE}/user/${userId}/leagues/nfl/${season}`),
  league: (id: string) => getJson<SleeperLeague>(`${BASE}/league/${id}`),
  users: (id: string) => getJson<SleeperUser[]>(`${BASE}/league/${id}/users`),
  rosters: (id: string) => getJson<SleeperRoster[]>(`${BASE}/league/${id}/rosters`),
  matchups: (id: string, week: number) => getJson<SleeperMatchup[]>(`${BASE}/league/${id}/matchups/${week}`),
  transactions: (id: string, week: number) =>
    getJson<SleeperTransaction[]>(`${BASE}/league/${id}/transactions/${week}`),
  winnersBracket: (id: string) => getJson<SleeperBracketMatch[]>(`${BASE}/league/${id}/winners_bracket`),
  losersBracket: (id: string) => getJson<SleeperBracketMatch[]>(`${BASE}/league/${id}/losers_bracket`),
  draft: (id: string) => getJson<SleeperDraft>(`${BASE}/draft/${id}`),
  draftPicks: (id: string) => getJson<SleeperDraftPick[]>(`${BASE}/draft/${id}/picks`),
  players: () => getJson<Record<string, SleeperPlayer>>(`${BASE}/players/nfl`, 1),
  // Unofficial endpoints: shapes are handled defensively in data/stats.ts
  weekStats: (season: string, week: number) =>
    getJson<unknown>(`${BASE_STATS}/stats/nfl/${season}/${week}?season_type=regular`, 0),
  weekProjections: (season: string, week: number) =>
    getJson<unknown>(`${BASE_STATS}/projections/nfl/${season}/${week}?season_type=regular`, 0),
  avatarUrl: (avatar: string | null | undefined) =>
    avatar ? `https://sleepercdn.com/avatars/thumbs/${avatar}` : null,
};

// ---- Player dictionary (~5 MB). Cached in IndexedDB for 24h as Sleeper requests. ----
const DB_NAME = 'sleeper-dashboard';
const STORE = 'kv';
const PLAYERS_KEY = 'players-nfl';
const TTL_MS = 24 * 60 * 60 * 1000;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => resolve(undefined);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Slim player record: keeps memory and cache small. */
export interface PlayerInfo {
  id: string;
  name: string;
  pos: string;
  positions: string[];
  team: string;
  age: number | null;
  exp: number | null;
}

function slim(p: SleeperPlayer, id: string): PlayerInfo {
  const pos = p.position ?? p.fantasy_positions?.[0] ?? '?';
  const name = p.full_name ?? ([p.first_name, p.last_name].filter(Boolean).join(' ') || id);
  return {
    id,
    name,
    pos,
    positions: p.fantasy_positions?.length ? p.fantasy_positions : [pos],
    team: p.team ?? 'FA',
    age: p.age ?? null,
    exp: p.years_exp ?? null,
  };
}

export async function loadPlayerDictionary(): Promise<Record<string, PlayerInfo>> {
  const cached = await idbGet<{ at: number; data: Record<string, PlayerInfo> }>(PLAYERS_KEY);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.data;
  const raw = await sleeper.players();
  if (!raw) {
    if (cached) return cached.data;
    throw new ApiError('Could not load the NFL player dictionary');
  }
  const data: Record<string, PlayerInfo> = {};
  for (const [id, p] of Object.entries(raw)) data[id] = slim(p, id);
  await idbSet(PLAYERS_KEY, { at: Date.now(), data });
  return data;
}
