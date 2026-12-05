import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { sleeper } from '../api/sleeper';
import { headToHead, loadHistory, ownerRecords, type HistorySeason } from '../analytics/history';
import { fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { heatmap } from '../components/charts';
import { Card, DataTable, Grid, Note } from '../components/ui';
import { demoSource } from '../data/demo';
import type { SleeperBracketMatch } from '../api/types';
import { useDash } from '../state';
import { DIV, SERIES, TEXT, TEXT_2 } from '../theme';

const short = (s: string) => (s.length > 12 ? `${s.slice(0, 11)}…` : s);

export default function History() {
  const { a } = useDash();
  const { d } = a;
  const [focus, setFocus] = useState<string>('');
  const [season, setSeason] = useState<string>('');
  const q = useQuery({
    queryKey: ['history', d.leagueId],
    queryFn: () => loadHistory(d.leagueId, d.isDemo ? demoSource : sleeper, 12),
    staleTime: Infinity,
  });
  const seasons = q.data ?? [];
  const owners = useMemo(() => ownerRecords(seasons), [seasons]);
  const h2h = useMemo(() => headToHead(seasons, owners), [seasons, owners]);

  if (q.isLoading) return <Note>Loading previous seasons… (each season is about 25 requests)</Note>;
  if (q.error) return <Note>Couldn't load league history: {(q.error as Error).message}</Note>;
  if (!seasons.length) return <Note>No history found.</Note>;
  const selected = seasons.find((s) => s.data.season === season) ?? seasons[seasons.length - 1];
  const nameOf = (hs: HistorySeason, rid: number | null) => (rid == null ? '–' : hs.data.teamById.get(rid)?.manager ?? `Team ${rid}`);
  const names = owners.map((o) => o.name);
  const years = seasons.map((s) => s.data.season);

  return (
    <div className="space-y-4">
      {seasons.length === 1 && <Note>This league has no earlier seasons linked on Sleeper, so history shows a single season.</Note>}
      <Grid>
        <Card title="All-time standings" subtitle="Regular-season record across every season Sleeper links to this league, by manager.">
          <DataTable initialSort={{ key: 'titles', dir: 'desc' }} rows={owners} columns={[
            { key: 'n', header: 'Manager', render: (r) => r.name, sort: (r) => r.name },
            { key: 's', header: 'Seasons', render: (r) => r.seasons, sort: (r) => r.seasons, align: 'right' },
            { key: 'rec', header: 'Record', render: (r) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`, sort: (r) => r.w, align: 'right' },
            { key: 'pct', header: 'Win %', render: (r) => pct(r.w / Math.max(1, r.w + r.l + r.t), 1), sort: (r) => r.w / Math.max(1, r.w + r.l + r.t), align: 'right' },
            { key: 'pf', header: 'PF / season', render: (r) => fmt(r.pf / r.seasons, 0), sort: (r) => r.pf / r.seasons, align: 'right' },
            { key: 'po', header: 'Playoffs', render: (r) => r.playoffs, sort: (r) => r.playoffs, align: 'right' },
            { key: 'ru', header: 'Finals lost', render: (r) => r.runnerUps, sort: (r) => r.runnerUps, align: 'right' },
            { key: 'titles', header: 'Titles', render: (r) => (r.titles ? `🏆 ${r.titles}` : '0'), sort: (r) => r.titles, align: 'right' },
          ]} />
        </Card>
        <Card title="Champions" subtitle="Winner of the championship game each season.">
          <DataTable rows={[...seasons].reverse()} columns={[
            { key: 'y', header: 'Season', render: (r) => r.data.season },
            { key: 'c', header: 'Champion', render: (r) => <b>{nameOf(r, r.champion)}</b> },
            { key: 'ru', header: 'Runner-up', render: (r) => nameOf(r, r.runnerUp) },
            { key: 'th', header: 'Third', render: (r) => nameOf(r, r.third) },
          ]} />
        </Card>
      </Grid>

      <Card
        title="Regular-season finish by year"
        subtitle="Lower is better. Pick a manager to follow their path."
        right={<select className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs" value={focus} onChange={(e) => setFocus(e.target.value)} aria-label="Highlight manager"><option value="">All managers</option>{owners.map((o) => <option key={o.ownerId} value={o.ownerId}>{o.name}</option>)}</select>}
      >
        <Chart height={340} option={{
          legend: { show: false },
          grid: { left: 8, right: 100, top: 12, bottom: 8, containLabel: true },
          xAxis: { type: 'category', data: years, ...axis() },
          yAxis: { type: 'value', inverse: true, min: 1, max: Math.max(...owners.map((o) => Math.max(...Object.values(o.ranks)))), interval: 1, ...axis() },
          tooltip: { trigger: 'item', formatter: (p: unknown) => { const x = p as { seriesName: string; name: string; value: number }; return `${x.seriesName}<br/>${x.name}: #${x.value}`; } },
          series: owners.map((o) => {
            const on = !focus || focus === o.ownerId;
            return {
              name: o.name, type: 'line', data: years.map((y) => o.ranks[y] ?? null), symbolSize: focus === o.ownerId ? 9 : 5,
              lineStyle: { width: focus === o.ownerId ? 3 : 1.5, color: focus === o.ownerId ? SERIES[0] : '#8a8a8a', opacity: !focus ? 0.7 : on ? 1 : 0.2 },
              itemStyle: { color: focus === o.ownerId ? SERIES[0] : '#8a8a8a', borderColor: '#191919', borderWidth: 1 },
              endLabel: { show: !focus || focus === o.ownerId, color: focus === o.ownerId ? TEXT : TEXT_2, fontSize: 10, formatter: () => o.name.slice(0, 14) },
              z: focus === o.ownerId ? 10 : 1,
            };
          }),
        }} />
      </Card>

      <Card title="All-time head-to-head" subtitle="Row manager's win % against column manager across every matchup (regular season and playoffs). Red = loses more than wins, blue = wins more. Hover for the record.">
        <Chart height={Math.max(340, names.length * 32 + 90)} option={heatmap({
          xs: names.map(short), ys: names, min: 0, max: 1, colors: DIV, xLabelRotate: 40,
          cells: h2h.wins.flatMap((row, y) => row.map((w, x) => {
            const l = h2h.wins[x][y];
            const g = w + l;
            return [x, y, x === y || !g ? null : w / g, x === y || !g ? '' : `${w}-${l}`] as [number, number, number | null, string];
          })),
          tip: (c, x, y) => { const w = h2h.wins[c[1]][c[0]]; const l = h2h.wins[c[0]][c[1]]; return `<b>${y}</b> vs <b>${x}</b><br/>${w}-${l}${w + l ? ` (${pct(w / (w + l))})` : ''}`; },
        })} />
      </Card>

      <Card
        title="Playoff bracket"
        right={<select className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs" value={selected.data.season} onChange={(e) => setSeason(e.target.value)} aria-label="Season">{seasons.map((s) => <option key={s.data.season}>{s.data.season}</option>)}</select>}
      >
        <Bracket hs={selected} nameOf={nameOf} />
      </Card>
    </div>
  );
}

function Bracket({ hs, nameOf }: { hs: HistorySeason; nameOf: (hs: HistorySeason, rid: number | null) => string }) {
  const matches = hs.data.winnersBracket;
  if (!matches.length) return <Note>No playoff bracket recorded for this season.</Note>;
  const rounds = [...new Set(matches.map((m) => m.r))].sort((x, y) => x - y);
  const side = (t: SleeperBracketMatch["t1"], win: boolean) => {
    const label = typeof t === 'number' ? nameOf(hs, t) : t && 'w' in t ? `Winner of match ${t.w}` : t && 'l' in t ? `Loser of match ${t.l}` : 'TBD';
    const id = typeof t === 'number' ? t : t && 'w' in t ? matches.find((x) => x.m === t.w)?.w ?? null : t && 'l' in t ? matches.find((x) => x.m === t.l)?.l ?? null : null;
    const resolved = typeof t === 'number' ? label : id != null ? nameOf(hs, id) : label;
    return <div className={`flex justify-between gap-3 px-2 py-1 ${win ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-2)]'}`}><span>{resolved}</span>{win && <span aria-label="winner">✓</span>}</div>;
  };
  return (
    <div className="flex gap-6 overflow-x-auto pb-2">
      {rounds.map((r) => (
        <div key={r} className="min-w-[220px] space-y-3">
          <div className="text-xs uppercase tracking-wide text-[var(--text-2)]">{r === rounds[rounds.length - 1] ? 'Final round' : `Round ${r}`}</div>
          {matches.filter((m) => m.r === r).map((m) => {
            const id = (t: SleeperBracketMatch['t1']) => (typeof t === 'number' ? t : t && 'w' in t ? matches.find((x) => x.m === t.w)?.w : t && 'l' in t ? matches.find((x) => x.m === t.l)?.l : null);
            return (
              <div key={m.m} className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[13px]">
                {m.p ? <div className="border-b border-[var(--border)] px-2 py-0.5 text-[10px] uppercase text-[var(--text-2)]">{m.p === 1 ? 'Championship' : m.p === 3 ? 'Third place' : `Place ${m.p}`}</div> : null}
                {side(m.t1, m.w != null && m.w === id(m.t1))}
                <div className="border-t border-[var(--border)]" />
                {side(m.t2, m.w != null && m.w === id(m.t2))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
