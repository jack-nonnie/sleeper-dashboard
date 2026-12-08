import { useQuery } from '@tanstack/react-query';
import { Component, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { sleeper } from './api/sleeper';
import type { SleeperLeague } from './api/types';
import { Analytics } from './analytics/store';
import { trackLeague } from './track';
import { Card, Note, Segmented, Select } from './components/ui';
import { demoPlayers, demoProjections, demoSource, DEMO_LEAGUE_ID } from './data/demo';
import { loadSeason } from './data/loadSeason';
import { loadPriorOrigins } from './data/origins';
import { loadProjections, loadStatPoints } from './data/stats';
import { DashCtx, type Scope } from './state';

const Overview = lazy(() => import('./pages/Overview'));
const Luck = lazy(() => import('./pages/Luck'));
const Lineups = lazy(() => import('./pages/Lineups'));
const Sources = lazy(() => import('./pages/Sources'));
const Draft = lazy(() => import('./pages/Draft'));
const Trades = lazy(() => import('./pages/Trades'));
const Waivers = lazy(() => import('./pages/Waivers'));
const Players = lazy(() => import('./pages/Players'));
const Weekly = lazy(() => import('./pages/Weekly'));
const History = lazy(() => import('./pages/History'));

const TABS = [
  { id: 'overview', label: 'Overview', C: Overview },
  { id: 'luck', label: 'Luck & schedule', C: Luck },
  { id: 'lineups', label: 'Lineups', C: Lineups },
  { id: 'sources', label: 'Roster sources', C: Sources },
  { id: 'draft', label: 'Draft', C: Draft },
  { id: 'trades', label: 'Trades', C: Trades },
  { id: 'waivers', label: 'Waivers & FAAB', C: Waivers },
  { id: 'players', label: 'Positions & players', C: Players },
  { id: 'weekly', label: 'Weekly', C: Weekly },
  { id: 'history', label: 'History', C: History },
] as const;
type TabId = (typeof TABS)[number]['id'];

function readUrl() {
  const p = new URLSearchParams(location.search);
  const tab = p.get('tab') as TabId | null;
  return {
    league: p.get('league') ?? (p.has('demo') ? DEMO_LEAGUE_ID : ''),
    tab: TABS.some((t) => t.id === tab) ? (tab as TabId) : 'overview',
    scope: (p.get('scope') === 'all' ? 'all' : 'regular') as Scope,
  };
}

function writeUrl(s: { league: string; tab: TabId; scope: Scope }) {
  const p = new URLSearchParams();
  if (s.league) p.set(s.league === DEMO_LEAGUE_ID ? 'demo' : 'league', s.league === DEMO_LEAGUE_ID ? '1' : s.league);
  if (s.league && s.tab !== 'overview') p.set('tab', s.tab);
  if (s.league && s.scope === 'all') p.set('scope', 'all');
  const q = p.toString();
  history.replaceState(null, '', q ? `?${q}` : location.pathname);
}

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    return this.state.err
      ? <Note>Something went wrong rendering this tab: {this.state.err.message}. Other tabs should still work.</Note>
      : this.props.children;
  }
}

export default function App() {
  const initial = useMemo(readUrl, []);
  const [league, setLeague] = useState(initial.league);
  const [tab, setTab] = useState<TabId>(initial.tab);
  const [scope, setScope] = useState<Scope>(initial.scope);
  useEffect(() => writeUrl({ league, tab, scope }), [league, tab, scope]);
  useEffect(() => trackLeague(league, league.startsWith('demo')), [league]);

  if (!league) return <Landing onPick={setLeague} />;
  return <Dashboard league={league} tab={tab} setTab={setTab} scope={scope} setScope={setScope} onLeave={() => setLeague('')} onLeague={setLeague} />;
}

function Dashboard({ league, tab, setTab, scope, setScope, onLeave, onLeague }: {
  league: string; tab: TabId; setTab: (t: TabId) => void; scope: Scope; setScope: (s: Scope) => void; onLeave: () => void; onLeague: (id: string) => void;
}) {
  const isDemo = league.startsWith('demo');
  const [progress, setProgress] = useState({ done: 0, total: 1, label: 'Starting' });
  const season = useQuery({
    queryKey: ['season', league],
    queryFn: () => loadSeason(league, {
      source: isDemo ? demoSource : undefined, players: isDemo ? demoPlayers(league) : undefined, isDemo,
      onProgress: (done, total, label) => setProgress({ done, total, label }),
    }),
  });
  const d = season.data;
  const allWeeks = useMemo(() => (d ? [...d.regularWeeks, ...d.playoffWeeks] : []), [d]);
  const proj = useQuery({
    queryKey: ['proj', league], enabled: !!d,
    queryFn: async () => (isDemo ? demoProjections(league) : await loadProjections(d!, allWeeks)),
  });
  const stats = useQuery({
    queryKey: ['stats', league], enabled: !!d && !isDemo,
    queryFn: () => loadStatPoints(d!, d!.regularWeeks),
  });
  const prior = useQuery({
    queryKey: ['prior', league], enabled: !!d && d.league.settings.type === 2,
    queryFn: () => loadPriorOrigins(league, isDemo ? demoSource : sleeper),
  });
  const chain = useQuery({
    queryKey: ['chain', league], enabled: !!d,
    queryFn: async () => {
      const out: { id: string; season: string }[] = [];
      let id: string | null = league;
      const src = isDemo ? demoSource : sleeper;
      while (id && out.length < 12) {
        const l: SleeperLeague | null = await src.league(id);
        if (!l) break;
        out.push({ id, season: l.season });
        id = l.previous_league_id && l.previous_league_id !== '0' ? l.previous_league_id : null;
      }
      return out;
    },
  });

  // The chain is walked backwards from the open league, so after switching to an older season it no longer
  // contains the newer ones. Remember every season seen for this chain so the user can always switch back.
  const [seasons, setSeasons] = useState<{ id: string; season: string }[]>([]);
  useEffect(() => {
    const found = chain.data;
    if (!found) return;
    setSeasons((prev) => {
      if (!prev.some((p) => found.some((f) => f.id === p.id))) return found;
      const byId = new Map([...prev, ...found].map((c) => [c.id, c]));
      return [...byId.values()].sort((x, y) => Number(y.season) - Number(x.season));
    });
  }, [chain.data]);

  const a = useMemo(
    () => (d ? new Analytics(d, scope === 'all' ? allWeeks : d.regularWeeks, proj.data ?? null, stats.data ?? null, prior.data ?? null) : null),
    [d, scope, allWeeks, proj.data, stats.data, prior.data],
  );
  const Active = TABS.find((t) => t.id === tab)!.C;

  if (season.error) {
    return (
      <Shell>
        <Card title="Couldn't load that league">
          <p className="mb-3 text-sm text-[var(--text-2)]">{(season.error as Error).message}</p>
          <button className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-sm text-white" onClick={onLeave}>Try another league</button>
        </Card>
      </Shell>
    );
  }
  if (!d || !a) {
    return (
      <Shell>
        <Card title="Loading league data">
          <div className="mb-2 h-2 overflow-hidden rounded bg-[var(--surface-2)]" role="progressbar" aria-valuenow={progress.done} aria-valuemax={progress.total}>
            <div className="h-full rounded bg-[var(--accent)] transition-all" style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }} />
          </div>
          <p className="text-xs text-[var(--text-2)]">{progress.label}… ({progress.done}/{progress.total})</p>
        </Card>
      </Shell>
    );
  }

  return (
    <DashCtx.Provider value={{ a, scope }}>
      <Shell
        title={`${d.name} · ${d.season}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {seasons.length > 1 && (
              <Select label="Season" value={league} onChange={onLeague} options={seasons.map((c) => ({ value: c.id, label: c.season }))} width={90} />
            )}
            <Segmented value={scope} onChange={setScope} options={[{ value: 'regular', label: 'Regular season' }, { value: 'all', label: '+ Playoffs' }]} />
            <button className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-2)] hover:text-[var(--text)]" onClick={onLeave}>Change league</button>
          </div>
        }
        tabs={
          <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={t.id === tab ? 'page' : undefined}
                className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${t.id === tab ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--text-2)] hover:text-[var(--text)]'}`}>
                {t.label}
              </button>
            ))}
          </nav>
        }
      >
        {d.isDemo && <div className="mb-4"><Note>You're looking at a <b className="text-[var(--text)]">generated demo league</b>, not real data. Enter your own league ID to see your league.</Note></div>}
        {d.status === 'in_season' && <div className="mb-4"><Note>Season in progress: stats cover weeks 1–{d.lastScored}.</Note></div>}
        <Boundary key={`${tab}-${scope}-${league}`}><Suspense fallback={<Note>Loading…</Note>}><Active /></Suspense></Boundary>
      </Shell>
    </DashCtx.Provider>
  );
}

function Shell({ title, right, tabs, children }: { title?: string; right?: ReactNode; tabs?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 pt-3">
          <h1 className="text-lg font-semibold">{title ?? 'Sleeper League Dashboard'}</h1>
          {right}
        </div>
        <div className="mx-auto max-w-[1400px] px-4 pt-1">{tabs}</div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-5">{children}</main>
      <footer className="mx-auto max-w-[1400px] px-4 pb-8 text-xs text-[var(--text-2)]">
        Data from the public Sleeper API. Not affiliated with Sleeper. Visits and league IDs are counted anonymously (no cookies).
      </footer>
    </div>
  );
}

function Landing({ onPick }: { onPick: (id: string) => void }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [leagues, setLeagues] = useState<SleeperLeague[] | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = input.trim();
    if (!v) return;
    setErr('');
    if (/^\d{12,}$/.test(v)) return onPick(v);
    setBusy(true);
    try {
      const user = await sleeper.user(v);
      if (!user) throw new Error(`No Sleeper user named "${v}". If you meant a league ID, it's the long number in the league's URL.`);
      const state = await sleeper.state();
      const season = state?.season ?? String(new Date().getFullYear());
      let ls = await sleeper.userLeagues(user.user_id, season);
      if (!ls?.length) ls = await sleeper.userLeagues(user.user_id, String(Number(season) - 1));
      if (!ls?.length) throw new Error(`${user.display_name} has no NFL leagues for ${season}.`);
      setLeagues(ls);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-xl pt-10">
        <h2 className="mb-2 text-3xl font-semibold tracking-tight">Understand your fantasy league.</h2>
        <p className="mb-6 text-[var(--text-2)]">Enter a Sleeper league ID or username to see luck, lineup mistakes, where points really came from, draft steals, trades and waivers.</p>
        <form onSubmit={submit} className="flex gap-2">
          <input
            value={input} onChange={(e) => setInput(e.target.value)} placeholder="League ID (e.g. 1124…) or Sleeper username" aria-label="League ID or username"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 outline-none placeholder:text-[var(--text-2)]" autoFocus
          />
          <button disabled={busy} className="rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-white disabled:opacity-60">{busy ? 'Looking…' : 'Go'}</button>
        </form>
        {err && <p role="alert" className="mt-3 text-sm text-[var(--bad)]">{err}</p>}
        <p className="mt-3 text-xs text-[var(--text-2)]">Find your league ID in the Sleeper URL: sleeper.com/leagues/<b>1234567890123456789</b>.</p>
        {leagues && (
          <div className="mt-6 space-y-2">
            <div className="text-sm text-[var(--text-2)]">Pick a league:</div>
            {leagues.map((l) => (
              <button key={l.league_id} onClick={() => onPick(l.league_id)} className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:border-[var(--accent)]">
                <span className="font-medium">{l.name}</span> <span className="text-xs text-[var(--text-2)]">{l.season} · {l.total_rosters} teams</span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-10 border-t border-[var(--border)] pt-4 text-sm text-[var(--text-2)]">
          Just looking? <button onClick={() => onPick(DEMO_LEAGUE_ID)} className="text-[var(--accent)] hover:underline">Try the demo league</button> (generated data, 3 seasons).
        </div>
      </div>
    </Shell>
  );
}
