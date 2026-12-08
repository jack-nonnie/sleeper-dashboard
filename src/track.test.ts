import { describe, expect, it } from 'vitest';
import { createTracker, hitPath, type TrackDeps } from './track';

function fake() {
  const loads: { src: string; endpoint: string; onLoad: () => void }[] = [];
  const hits: { path: string; title: string }[] = [];
  let ready = false;
  const deps: TrackDeps = {
    loadScript: (src, endpoint, onLoad) => loads.push({ src, endpoint, onLoad }),
    counter: () => (ready ? { count: (o) => hits.push(o) } : undefined),
  };
  return { deps, loads, hits, ready: () => { ready = true; loads[0].onLoad(); } };
}

describe('visit tracking', () => {
  it('builds the page path for a league, with demos grouped together', () => {
    expect(hitPath('1312109499321946112', false)).toBe('/league/1312109499321946112');
    expect(hitPath('demo-dynasty', true)).toBe('/demo');
    expect(hitPath('', false)).toBe('/'); // the home page, before a league is chosen
  });

  it('does nothing without a site code', () => {
    for (const code of [undefined, '', '  ']) {
      const f = fake();
      createTracker(code, f.deps)('123', false);
      expect(f.loads).toHaveLength(0);
    }
  });

  it('loads the counter once, queues hits until it is ready, and sends each league once', () => {
    const f = fake();
    const track = createTracker('my-site', f.deps);
    track('111', false);
    track('222', false);
    expect(f.loads).toHaveLength(1);
    expect(f.loads[0].src).toBe('https://gc.zgo.at/count.js');
    expect(f.loads[0].endpoint).toBe('https://my-site.goatcounter.com/count');
    expect(f.hits).toHaveLength(0); // not loaded yet
    f.ready();
    expect(f.hits.map((h) => h.path)).toEqual(['/league/111', '/league/222']);
    track('111', false); // already counted this page load
    track('333', false);
    track('demo', true);
    track('demo-dynasty', true); // same /demo path
    expect(f.hits.map((h) => h.path)).toEqual(['/league/111', '/league/222', '/league/333', '/demo']);
    expect(f.loads).toHaveLength(1);
    track('', false);
    track('', false);
    expect(f.hits.map((h) => h.path)).toEqual(['/league/111', '/league/222', '/league/333', '/demo', '/']);
  });
});
