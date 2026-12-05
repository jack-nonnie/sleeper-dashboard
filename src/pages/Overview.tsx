import { sortStandings } from '../analytics/standings';
import { fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { Card, DataTable, Delta, Grid, Note, Stat, TeamLabel } from '../components/ui';
import { tn, useDash } from '../state';
import { SERIES, TEXT, TEXT_2, MUTED } from '../theme';

export default function Overview() {
  const { a } = useDash();
  const { d } = a;
  const st = sortStandings(a.standings);
  const ls = new Map(a.lineupSummary.map((l) => [l.rosterId, l]));
  const pw = new Map(a.power.map((p) => [p.rosterId, p]));
  if (!st.length || !st[0].games) return <Note>No completed games yet for this scope.</Note>;

  const best = (f: (s: (typeof st)[number]) => number, dir: 1 | -1 = 1) => [...st].sort((x, y) => dir * (f(y) - f(x)))[0];
  const topPf = best((s) => s.pf);
  const lucky = best((s) => s.luck);
  const unlucky = best((s) => s.luck, -1);
  const effBest = [...a.lineupSummary].sort((x, y) => y.efficiency - x.efficiency)[0];
  const hi = a.lineups.length ? [...a.lineups].sort((x, y) => y.actual - x.actual)[0] : null;
  const leagueAvgPf = st.reduce((n, s) => n + s.pf, 0) / st.length;
  const leagueAvgPa = st.reduce((n, s) => n + s.pa, 0) / st.length;

  return (
    <div className="space-y-4">
      <Grid cols={4}>
        <Stat label="Most points" value={fmt(topPf.pf)} sub={tn(a, topPf.rosterId)} />
        <Stat label="Luckiest" value={<Delta v={lucky.luck} d={1} suffix=" W" />} sub={tn(a, lucky.rosterId)} />
        <Stat label="Unluckiest" value={<Delta v={unlucky.luck} d={1} suffix=" W" />} sub={tn(a, unlucky.rosterId)} />
        <Stat label="Best lineup manager" value={pct(effBest?.efficiency ?? 0, 1)} sub={tn(a, effBest?.rosterId)} />
      </Grid>
      {hi && <Note>Highest score of the season: <b className="text-[var(--text)]">{fmt(hi.actual, 2)}</b> by {tn(a, hi.rosterId)} in week {hi.week}.</Note>}

      <Card title="Standings" subtitle="Expected wins (all-play) = each week, the share of the other teams you outscored. Luck = actual wins minus expected wins. Efficiency = actual points ÷ points from the perfect lineup.">
        <DataTable
          initialSort={{ key: 'rank', dir: 'asc' }}
          rows={st.map((s, i) => ({ s, i }))}
          columns={[
            { key: 'rank', header: '#', render: (r) => r.i + 1, sort: (r) => r.i },
            { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.s.rosterId} />, sort: (r) => tn(a, r.s.rosterId) },
            { key: 'rec', header: 'Record', render: (r) => `${r.s.w}-${r.s.l}${r.s.t ? `-${r.s.t}` : ''}`, sort: (r) => r.s.w + r.s.t / 2, align: 'right' },
            { key: 'pf', header: 'PF', render: (r) => fmt(r.s.pf), sort: (r) => r.s.pf, align: 'right' },
            { key: 'pa', header: 'PA', render: (r) => fmt(r.s.pa), sort: (r) => r.s.pa, align: 'right' },
            { key: 'avg', header: 'Avg', render: (r) => fmt(r.s.avg), sort: (r) => r.s.avg, align: 'right' },
            { key: 'exp', header: 'Exp. W', title: 'Expected wins (all-play)', render: (r) => fmt(r.s.expW), sort: (r) => r.s.expW, align: 'right' },
            { key: 'luck', header: 'Luck', render: (r) => <Delta v={r.s.luck} />, sort: (r) => r.s.luck, align: 'right' },
            { key: 'opt', header: 'Perfect PF', render: (r) => fmt(ls.get(r.s.rosterId)?.optimal ?? 0), sort: (r) => ls.get(r.s.rosterId)?.optimal ?? 0, align: 'right' },
            { key: 'eff', header: 'Eff.', render: (r) => pct(ls.get(r.s.rosterId)?.efficiency ?? 0, 1), sort: (r) => ls.get(r.s.rosterId)?.efficiency ?? 0, align: 'right' },
            { key: 'streak', header: 'Streak', render: (r) => r.s.streak, align: 'right' },
            { key: 'pr', header: 'Power', title: 'Power rank: season scoring, all-play strength and last-3-week form', render: (r) => `#${pw.get(r.s.rosterId)?.rank ?? '–'}`, sort: (r) => -(pw.get(r.s.rosterId)?.rank ?? 99), align: 'right' },
          ]}
        />
      </Card>

      <Grid>
        <Card title="Points for vs points against" subtitle="Top-left: dominant (scores a lot, faces little). Top-right: strong but facing tough opponents. Bottom-left: weak team, easy schedule. Bottom-right: weak and facing strong opponents. Dashed lines are league averages.">
          <Chart height={360} option={{
            grid: { left: 28, right: 90, top: 16, bottom: 28, containLabel: true },
            xAxis: { type: 'value', name: 'Points against', nameLocation: 'middle', nameGap: 28, scale: true, ...axis() },
            yAxis: { type: 'value', name: 'Points for', nameLocation: 'middle', nameGap: 52, scale: true, ...axis() },
            tooltip: { formatter: (p: unknown) => { const q = p as { data: [number, number, string] }; return `${q.data[2]}<br/>PF ${fmt(q.data[1])} · PA ${fmt(q.data[0])}`; } },
            series: [{
              type: 'scatter', symbolSize: 12, itemStyle: { color: SERIES[0], borderColor: '#191919', borderWidth: 2 },
              data: st.map((s) => [s.pa, s.pf, tn(a, s.rosterId)]),
              label: { show: true, position: 'right', color: TEXT_2, fontSize: 10, formatter: (p: unknown) => (p as { data: [number, number, string] }).data[2].slice(0, 14) },
              labelLayout: { moveOverlap: 'shiftY' },
              markLine: { silent: true, symbol: 'none', lineStyle: { color: MUTED, type: 'dashed' }, label: { show: false }, data: [{ xAxis: leagueAvgPa }, { yAxis: leagueAvgPf }] },
            }],
          }} />
        </Card>
        <Card title="Points per week" subtitle="Average weekly score.">
          <Chart height={360} option={{
            grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
            xAxis: { type: 'value', scale: true, ...axis() },
            yAxis: { type: 'category', inverse: true, data: [...st].sort((x, y) => y.avg - x.avg).map((s) => tn(a, s.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            series: [{
              type: 'bar', barWidth: 10, itemStyle: { color: SERIES[0], borderRadius: [0, 4, 4, 0] },
              data: [...st].sort((x, y) => y.avg - x.avg).map((s) => +s.avg.toFixed(2)),
              label: { show: true, position: 'right', color: TEXT_2, formatter: (p: unknown) => fmt((p as { value: number }).value) },
            }],
          }} />
        </Card>
      </Grid>
    </div>
  );
}
