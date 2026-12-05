import { useState } from 'react';
import { boxStats, fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { heatmap } from '../components/charts';
import { Card, DataTable, Grid, Note, TeamLabel } from '../components/ui';
import { tn, useDash } from '../state';
import { MUTED, SERIES, TEXT, TEXT_2 } from '../theme';

export default function Weekly() {
  const { a } = useDash();
  const { d } = a;
  const weeks = a.weeks;
  const [focus, setFocus] = useState<number | null>(null);
  if (!weeks.length) return <Note>No scored weeks yet.</Note>;
  const n = d.teams.length;
  const st = a.standings;
  const byAvg = [...st].sort((x, y) => y.avg - x.avg);
  const minScore = Math.min(...st.flatMap((s) => s.weekly.map((w) => w.pts)));
  const boxes = byAvg.map((s) => boxStats(s.weekly.map((w) => w.pts)));
  const power = a.power;

  return (
    <div className="space-y-4">
      <Grid>
        <Card title="Power rankings" subtitle="Blend of season scoring (40%), all-play strength (30%) and the last three weeks (30%), scaled 0-100.">
          <DataTable dense rows={power} columns={[
            { key: 'r', header: '#', render: (r) => r.rank, align: 'right' },
            { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} /> },
            { key: 'bar', header: 'Score', render: (r) => (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-2 w-28 overflow-hidden rounded bg-[var(--surface-2)]"><span className="block h-full rounded" style={{ width: `${r.score}%`, background: SERIES[0] }} /></span>
                {r.score.toFixed(0)}
              </span>
            ) },
            { key: 'f', header: 'Last 3 avg', render: (r) => fmt(r.form), align: 'right' },
          ]} />
        </Card>
        <Card title="Consistency" subtitle="Weekly score range per team: box = middle half of weeks, whiskers = best and worst weeks. Wide boxes mean boom-or-bust.">
          <Chart height={Math.max(320, n * 26 + 40)} option={{
            grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
            xAxis: { type: 'value', min: Math.floor(minScore / 10) * 10, ...axis() },
            yAxis: { type: 'category', inverse: true, data: byAvg.map((s) => tn(a, s.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: { formatter: (p: unknown) => { const q = p as { name: string; data: number[] }; const [mn, q1, med, q3, mx] = q.data.slice(-5); const s = byAvg.find((x) => tn(a, x.rosterId) === q.name); return `<b>${q.name}</b><br/>Best ${fmt(mx)} · Q3 ${fmt(q3)}<br/>Median ${fmt(med)}<br/>Q1 ${fmt(q1)} · Worst ${fmt(mn)}${s ? `<br/>Std dev ${fmt(s.sd)}` : ''}`; } },
            series: [{
              type: 'boxplot', boxWidth: [8, 14],
              itemStyle: { color: SERIES[0], borderColor: TEXT_2, borderWidth: 1.5 },
              data: boxes.map((b) => ({ value: b })),
            }],
          }} />
        </Card>
      </Grid>

      <Card title="Weekly scores" subtitle="Color = that week's rank among all teams (bright = top scorer). Numbers are points.">
        <Chart height={Math.max(320, n * 30 + 80)} option={heatmap({
          xs: weeks.map((w) => `W${w}`), ys: d.teams.map((t) => t.name), min: 1, max: n, colors: ['#cce3fd', '#6aabf1', '#2370cd', '#1757ac', '#0e3d7e'], darkText: (t) => t < 0.4,
          cells: d.teams.flatMap((t, y) => weeks.map((w, x) => {
            const r = st.find((s) => s.rosterId === t.rosterId)?.weekly.find((k) => k.week === w);
            return [x, y, r ? r.rank : null, r ? String(Math.round(r.pts)) : ''] as [number, number, number | null, string];
          })),
          tip: (_c, x, y) => { const r = st.find((s) => tn(a, s.rosterId) === y)?.weekly.find((k) => `W${k.week}` === x); return `<b>${y}</b> · ${x}<br/>${r ? `${fmt(r.pts, 2)} pts · rank ${r.rank}/${n}${r.result ? ` · ${r.result}` : ''}` : '–'}`; },
        })} />
      </Card>

      <Card
        title="Standings race"
        subtitle="Rank by cumulative record (then points) after each week. Pick a team to highlight."
        right={<select className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs" value={focus ?? ''} onChange={(e) => setFocus(e.target.value ? Number(e.target.value) : null)} aria-label="Highlight team"><option value="">All teams</option>{d.teams.map((t) => <option key={t.rosterId} value={t.rosterId}>{t.name}</option>)}</select>}
      >
        <Chart height={360} option={{
          legend: { show: false },
          grid: { left: 8, right: 130, top: 12, bottom: 8, containLabel: true },
          xAxis: { type: 'category', data: weeks.map((w) => `W${w}`), ...axis() },
          yAxis: { type: 'value', inverse: true, min: 1, max: n, interval: 1, ...axis() },
          tooltip: { trigger: 'item', formatter: (p: unknown) => { const q = p as { seriesName: string; name: string; value: number }; return `${q.seriesName}<br/>${q.name}: #${q.value}`; } },
          series: a.ranks.map((r) => {
            const on = focus == null || focus === r.rosterId;
            return {
              name: tn(a, r.rosterId), type: 'line', data: r.ranks, symbolSize: focus === r.rosterId ? 9 : 5, smooth: false,
              lineStyle: { width: focus === r.rosterId ? 3 : 1.5, color: on ? (focus === r.rosterId ? SERIES[0] : '#8a8a8a') : MUTED, opacity: focus == null ? 0.7 : on ? 1 : 0.25 },
              itemStyle: { color: focus === r.rosterId ? SERIES[0] : '#8a8a8a', borderColor: '#191919', borderWidth: 1 },
              z: focus === r.rosterId ? 10 : 1,
              endLabel: { show: focus == null || focus === r.rosterId, color: focus === r.rosterId ? TEXT : TEXT_2, fontSize: 10, formatter: () => tn(a, r.rosterId).slice(0, 16) },
            };
          }),
        }} />
      </Card>

      <Card title="Weekly awards" subtitle="Top and bottom score, biggest blowout, closest game, most bench points, and best lineup efficiency (the week's best manager).">
        <DataTable dense rows={a.awards} columns={[
          { key: 'w', header: 'Wk', render: (r) => r.week },
          { key: 'top', header: 'Top score', render: (r) => <span>{tn(a, r.top.rosterId)} <b>{fmt(r.top.pts)}</b></span> },
          { key: 'low', header: 'Low score', render: (r) => <span>{tn(a, r.low.rosterId)} <b>{fmt(r.low.pts)}</b></span> },
          { key: 'blow', header: 'Blowout', render: (r) => (r.blowout ? <span>{tn(a, r.blowout.winner)} by <b>{fmt(r.blowout.margin)}</b></span> : '–') },
          { key: 'close', header: 'Closest', render: (r) => (r.closest ? <span>{tn(a, r.closest.winner)} by <b>{fmt(r.closest.margin, 2)}</b></span> : '–') },
          { key: 'bench', header: 'Best bench', render: (r) => <span>{tn(a, r.bench.rosterId)} <b>{fmt(r.bench.pts)}</b></span> },
          { key: 'mgr', header: 'Manager of the week', render: (r) => (r.manager ? <span>{tn(a, r.manager.rosterId)} <b>{pct(r.manager.efficiency, 0)}</b></span> : '–') },
        ]} />
      </Card>
    </div>
  );
}
