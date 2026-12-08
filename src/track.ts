/**
 * Optional, anonymous visit counting with GoatCounter (https://www.goatcounter.com): no cookies, no API key.
 * GoatCounter itself ignores visits from localhost, so local development and screenshots never count. Each league opened is recorded once per page load as the page `/league/<id>`, and the home
 * page (no league yet) as `/`, so the site's visitor total also includes people who never open a league.
 */

/** Page path recorded for a league; demo leagues share one path so they don't mix with real league IDs, and no league is the home page. */
export const hitPath = (leagueId: string, isDemo: boolean) => (isDemo ? '/demo' : leagueId ? `/league/${leagueId}` : '/');

interface Counter { count: (o: { path: string; title: string }) => void }
export interface TrackDeps {
  /** Adds the GoatCounter script; calls `onLoad` when it is ready. */
  loadScript: (src: string, endpoint: string, onLoad: () => void) => void;
  counter: () => Counter | undefined;
}

export function createTracker(code: string | undefined, deps: TrackDeps) {
  const seen = new Set<string>();
  let loaded = false;
  let loading = false;
  const queue: { path: string; title: string }[] = [];
  const flush = () => { const c = deps.counter(); if (c) for (const hit of queue.splice(0)) c.count(hit); };
  return function trackLeague(leagueId: string, isDemo: boolean) {
    if (!code?.trim()) return;
    const path = hitPath(leagueId, isDemo);
    if (seen.has(path)) return;
    seen.add(path);
    queue.push({ path, title: isDemo ? 'Demo league' : leagueId ? `League ${leagueId}` : 'Home' });
    if (loaded) return flush();
    if (loading) return;
    loading = true;
    deps.loadScript('https://gc.zgo.at/count.js', `https://${code.trim()}.goatcounter.com/count`, () => { loaded = true; flush(); });
  };
}

const browserDeps: TrackDeps = {
  loadScript(src, endpoint, onLoad) {
    const s = document.createElement('script');
    s.async = true;
    s.src = src;
    s.dataset.goatcounter = endpoint;
    // The app is one page and keeps the league in the query string, so we send each hit ourselves.
    s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true });
    s.onload = onLoad;
    document.head.appendChild(s);
  },
  counter: () => (window as unknown as { goatcounter?: Counter }).goatcounter,
};

/** This site's GoatCounter code (a public identifier, not a secret). Build with VITE_GOATCOUNTER_CODE set to another code, or to an empty string, to change or switch it off. */
export const DEFAULT_CODE = 'jacknonnie';

export const trackLeague = createTracker(import.meta.env.VITE_GOATCOUNTER_CODE ?? DEFAULT_CODE, browserDeps);
