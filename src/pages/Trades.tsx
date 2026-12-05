import { fmt } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { heatmap } from '../components/charts';
import { Card, DataTable, Delta, Grid, Note, PlayerLabel, Stat, TeamLabel } from '../components/ui';
import { tn, useDash } from '../state';
import { BAD, GOOD, TEXT, TEXT_2 } from '../theme';

const GRADE_TONE: Record<string, string> = { A: 'text-[var(--good)]', B: 'text-[var(--good)]', C: 'text-[var(--text-2)]', D: 'text-[var(--bad)]', F: 'text-[var(--bad)]' };
const short = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);

export default function Trades() {
  const { a } = useDash();
  const { d } = a;
  const trades = a.trades;
  if (!trades.length) return <Note>No completed trades in this league for the selected weeks.</Note>;
  const teams = [...a.tradeTeams].sort((x, y) => y.net - x.net);
  const lopsided = [...trades].sort((x, y) => Math.max(...y.sides.map((s) => Math.abs(s.net))) - Math.max(...x.sides.map((s) => Math.abs(s.net))))[0];
  const topSide = [...lopsided.sides].sort((x, y) => y.net - x.net)[0];
  const best = teams[0];
  const worst = teams[teams.length - 1];
  const names = d.teams.map((t) => t.name);

  return (
    <div className="space-y-4">
      <Grid cols={3}>
        <Stat label="Completed trades" value={trades.length} sub={`${trades.reduce((n, t) => n + t.sides.reduce((m, s) => m + s.received.length, 0), 0)} players moved`} />
        <Stat label="Best trader (net started points)" value={<Delta v={best.net} d={0} />} sub={tn(a, best.rosterId)} />
        <Stat label="Worst trader" value={<Delta v={worst.net} d={0} />} sub={tn(a, worst.rosterId)} />
      </Grid>
      <Note>
        Net = started points the players you received gave your team after the trade, minus started points the players you sent gave their new teams. It's hindsight, not intent: it measures what actually happened on the field, ignoring bench depth and draft picks.
      </Note>

      <Grid>
        <Card title="Net points from trades" subtitle="Started points gained minus started points given away.">
          <Chart height={Math.max(260, teams.length * 26)} option={{
            grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
            xAxis: { type: 'value', ...axis() },
            yAxis: { type: 'category', inverse: true, data: teams.map((t) => tn(a, t.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            series: [{
              type: 'bar', barWidth: 12,
              data: teams.map((t) => ({ value: +t.net.toFixed(1), itemStyle: { color: t.net >= 0 ? GOOD : BAD, borderRadius: t.net >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
              label: { show: true, color: TEXT_2, position: 'right', formatter: (p: unknown) => { const v = (p as { value: number }).value; return `${v >= 0 ? '▲ +' : '▼ '}${v.toFixed(0)}`; } },
            }],
          }} />
        </Card>
        <Card title="Who trades with whom" subtitle="Number of trades between each pair of teams.">
          <Chart height={Math.max(300, names.length * 30 + 80)} option={heatmap({
            xs: names.map(short), ys: names, min: 0, max: Math.max(2, ...a.tradeNet.flat()), xLabelRotate: 40,
            cells: a.tradeNet.flatMap((row, y) => row.map((v, x) => [x, y, x === y || !v ? null : v, v ? String(v) : ''] as [number, number, number | null, string])),
            tip: (c, x, y) => `${y} ↔ ${x}<br/><b>${c[2] ?? 0}</b> trades`,
          })} />
        </Card>
      </Grid>

      <Card title="Team trade record">
        <DataTable initialSort={{ key: 'net', dir: 'desc' }} rows={a.tradeTeams} columns={[
          { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
          { key: 'n', header: 'Trades', render: (r) => r.trades, sort: (r) => r.trades, align: 'right' },
          { key: 'wl', header: 'Won / lost', render: (r) => `${r.wins}-${r.losses}`, sort: (r) => r.wins - r.losses, align: 'right' },
          { key: 'gain', header: 'Pts gained', render: (r) => fmt(r.gain, 0), sort: (r) => r.gain, align: 'right' },
          { key: 'gave', header: 'Pts given up', render: (r) => fmt(r.gaveUp, 0), sort: (r) => r.gaveUp, align: 'right' },
          { key: 'net', header: 'Net', render: (r) => <Delta v={r.net} d={0} />, sort: (r) => r.net, align: 'right' },
        ]} />
      </Card>

      <Note>
        Biggest lopsided trade: week {lopsided.txn.leg}, <b className="text-[var(--text)]">{tn(a, topSide.rosterId)}</b> came out {fmt(topSide.net, 0)} started points ahead.
      </Note>

      <div className="grid gap-4 xl:grid-cols-2">
        {trades.map((t) => (
          <Card key={t.txn.id} title={`Week ${t.txn.leg}: ${t.sides.map((s) => tn(a, s.rosterId)).join(' ↔ ')}`}
            right={<div className="flex gap-2 text-sm">{t.sides.map((s) => <span key={s.rosterId} title={`${tn(a, s.rosterId)} grade`} className={`rounded border border-[var(--border)] px-2 py-0.5 font-semibold ${GRADE_TONE[s.grade]}`}>{s.grade}</span>)}</div>}>
            {t.sides.map((s) => (
              <div key={s.rosterId} className="mb-3 last:mb-0">
                <div className="mb-1 flex items-center justify-between text-xs text-[var(--text-2)]">
                  <span><b className="text-[var(--text)]">{tn(a, s.rosterId)}</b> received</span>
                  <span>net <Delta v={s.net} d={0} /></span>
                </div>
                {s.received.length ? (
                  <DataTable dense rows={s.received} columns={[
                    { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
                    { key: 'b', header: 'PPG before', render: (r) => (r.ppgBefore == null ? '–' : fmt(r.ppgBefore)), align: 'right' },
                    { key: 'a', header: 'PPG after', render: (r) => (r.ppgAfter == null ? '–' : fmt(r.ppgAfter)), align: 'right' },
                    { key: 's', header: 'Starts', render: (r) => `${r.starts}/${r.weeksAfter}`, align: 'right' },
                    { key: 'pts', header: 'Started pts', render: (r) => fmt(r.startedPoints), align: 'right' },
                  ]} />
                ) : <div className="text-xs text-[var(--text-2)]">No players</div>}
                {s.picksIn.length > 0 && <div className="mt-1 text-xs text-[var(--text-2)]">+ picks: {s.picksIn.join(', ')}</div>}
              </div>
            ))}
          </Card>
        ))}
      </div>
    </div>
  );
}
