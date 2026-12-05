import { useMemo, useState } from 'react';
import FlexSection from './FlexSection';
import { FLEX, playerProjections } from '../analytics/projections';
import { fmt, pct, sum } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { Card, DataTable, Delta, Grid, Note, PlayerLabel, Select, TeamLabel } from '../components/ui';
import { playerOf } from '../data/model';
import { tn, useDash } from '../state';
import { MUTED, POS_COLOR, SERIES, SURFACE, TEXT, TEXT_2 } from '../theme';

export default function Players() {
  const { a } = useDash();
  const { d } = a;
  const { positions, byTeam, leagueAvg } = a.positions;
  const [team, setTeam] = useState(d.teams[0]?.rosterId ?? 0);
  const [projTeam, setProjTeam] = useState<number | 'all'>('all');
  const [projPos, setProjPos] = useState('all');
  const order = [...d.teams].sort((x, y) => sum(Object.values(byTeam.get(y.rosterId) ?? {})) - sum(Object.values(byTeam.get(x.rosterId) ?? {})));
  const proj = a.proj;

  const aggregated = useMemo(() => playerProjections(a.projRows, projTeam, 3, projPos), [a.projRows, projTeam, projPos]);
  const projPositions = useMemo(() => {
    const set = new Set(a.projRows.filter((r) => r.started).map((r) => r.pos));
    const list = [...set].filter(Boolean).sort((x, y) => (a.positions.positions.indexOf(x) + 1 || 99) - (a.positions.positions.indexOf(y) + 1 || 99) || x.localeCompare(y));
    const hasFlex = a.projRows.some((r) => r.inFlex);
    return [{ value: 'all', label: 'All positions' }, ...list.map((p) => ({ value: p, label: p })), ...(hasFlex ? [{ value: FLEX, label: 'Flex (started in a flex slot)' }] : [])];
  }, [a.projRows, a.positions.positions]);

  if (!a.starts.length) return <Note>No scored weeks yet.</Note>;
  const projTeams = projTeam === 'all' ? a.projTeams : a.projTeams.filter((t) => t.rosterId === projTeam);
  const posNote = projPos === 'all' ? '' : projPos === FLEX ? ' Showing starts made in a flex slot.' : ` Showing ${projPos} only.`;
  const projStarters = a.projRows.filter((r) => r.started && (projTeam === 'all' || r.rosterId === projTeam));

  // Positions have very different point scales, so the radar shows each position as % of the league average.
  const rel = (id: number, p: string) => ((byTeam.get(id)?.[p] ?? 0) / (leagueAvg[p] || 1)) * 100;
  const radarMax = Math.max(130, ...positions.map((p) => rel(team, p) + 10));
  return (
    <div className="space-y-4">
      <Grid>
        <Card title="Points by position" subtitle="Started points by position for each team. Position share hints at where a roster's strength lives.">
          <Chart height={Math.max(320, order.length * 30 + 50)} option={{
            legend: { data: positions },
            grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
            xAxis: { type: 'value', ...axis() },
            yAxis: { type: 'category', inverse: true, data: order.map((t) => t.name), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: {
              trigger: 'axis', axisPointer: { type: 'shadow' },
              formatter: (ps: unknown) => {
                const arr = ps as { axisValue: string; seriesName: string; value: number; marker: string; dataIndex: number }[];
                const id = order[arr[0].dataIndex].rosterId;
                const total = sum(positions.map((pos) => byTeam.get(id)?.[pos] ?? 0));
                const lines = arr.filter((x) => x.value > 0).map((x) => `${x.marker}${x.seriesName} ${fmt(x.value, 0)} (${pct(x.value / (total || 1))})`);
                return `<b>${arr[0].axisValue}</b><br/>${lines.join('<br/>')}<br/><span style="color:${TEXT_2}">Total ${fmt(total, 0)}</span>`;
              },
            },
            series: positions.map((pos) => ({
              name: pos, type: 'bar', stack: 'p', barWidth: 14, itemStyle: { color: POS_COLOR[pos] ?? MUTED, borderColor: SURFACE, borderWidth: 1 },
              data: order.map((t) => +(byTeam.get(t.rosterId)?.[pos] ?? 0).toFixed(1)),
            })),
          }} />
        </Card>
        <Card
          title="Position strengths vs league average"
          subtitle="Each position as a % of the league-average team at that position. The dashed ring is 100% (average)."
          right={<Select label="Team" value={team} onChange={setTeam} options={d.teams.map((t) => ({ value: t.rosterId, label: t.name }))} />}
        >
          <Chart height={Math.max(320, order.length * 30 + 50)} option={{
            legend: { data: [tn(a, team), 'League average (100%)'] },
            radar: { indicator: positions.map((p) => ({ name: p, max: radarMax })), splitLine: { lineStyle: { color: '#2d2d2d' } }, splitArea: { show: false }, axisLine: { lineStyle: { color: '#2d2d2d' } }, axisName: { color: TEXT } },
            tooltip: {},
            series: [{
              type: 'radar',
              data: [
                { name: tn(a, team), value: positions.map((p) => Math.round(rel(team, p))), lineStyle: { color: SERIES[0], width: 2 }, itemStyle: { color: SERIES[0] }, areaStyle: { color: SERIES[0], opacity: 0.18 } },
                { name: 'League average (100%)', value: positions.map(() => 100), lineStyle: { color: TEXT_2, type: 'dashed', width: 1.5 }, itemStyle: { color: TEXT_2 }, areaStyle: { opacity: 0 } },
              ],
            }],
          }} />
        </Card>
      </Grid>

      <Grid>
        <Card title="NFL team exposure" subtitle="Share of each team's started points that came from players on the same NFL team (current NFL teams).">
          <DataTable dense rows={a.exposure} initialSort={{ key: 'top', dir: 'desc' }} columns={[
            { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
            { key: 'top', header: 'Most exposed to', render: (r) => <span>{r.top.map((x) => `${x.nfl} ${pct(x.share)}`).join(' · ')}</span>, sort: (r) => r.top[0]?.share ?? 0 },
            { key: 'n', header: 'NFL teams used', render: (r) => r.distinct, sort: (r) => r.distinct, align: 'right' },
          ]} />
        </Card>
        <Card title="QB stacks" subtitle="Weeks a team started a QB together with a WR or TE from the same NFL team, and what the pair scored.">
          <DataTable dense rows={a.stacks} initialSort={{ key: 'weeks', dir: 'desc' }} columns={[
            { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
            { key: 'weeks', header: 'Stacked weeks', render: (r) => r.weeks, sort: (r) => r.weeks, align: 'right' },
            { key: 'pts', header: 'Stack pts', render: (r) => fmt(r.points, 0), sort: (r) => r.points, align: 'right' },
            { key: 'avg', header: 'Avg pass-catcher pts', render: (r) => (r.weeks ? fmt(r.avgBonus) : '–'), sort: (r) => r.avgBonus, align: 'right' },
          ]} />
        </Card>
      </Grid>

      <Card title="Nemesis players" subtitle="The opposing starter who scored the most points against each team over the season.">
        <DataTable dense rows={a.nemeses} initialSort={{ key: 'pts', dir: 'desc' }} columns={[
          { key: 't', header: 'Victim', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
          { key: 'p', header: 'Nemesis', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
          { key: 'g', header: 'Games', render: (r) => r.games, align: 'right' },
          { key: 'best', header: 'Best game', render: (r) => fmt(r.best), sort: (r) => r.best, align: 'right' },
          { key: 'pts', header: 'Total vs. them', render: (r) => fmt(r.points), sort: (r) => r.points, align: 'right' },
        ]} />
      </Card>

      <FlexSection />

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <h2 className="text-base font-semibold">Projected vs actual</h2>
        {proj && <div className="flex flex-wrap gap-2"><Select label="Team" value={projTeam} onChange={setProjTeam} options={[{ value: 'all' as const, label: 'All teams' }, ...d.teams.map((t) => ({ value: t.rosterId as number | 'all', label: t.name }))]} /><Select label="Position" value={projPos} onChange={setProjPos} options={projPositions} width={200} /></div>}
      </div>
      {!proj ? (
        <Note>
          Projections are unavailable. They come from Sleeper's unofficial stats endpoint (<code>api.sleeper.com</code>), which isn't part of the documented API and may be blocked or changed. Everything else on this page still works.
        </Note>
      ) : (
        <>
          <Note>Projections come from Sleeper's unofficial stats endpoint, scored with this league's own scoring settings, so treat small differences as approximate.</Note>
          <Grid>
            <Card title="Starters: projected vs actual" subtitle="Total points above or below projection from each team's starters. 'Followed projections' = what the team would have scored starting the highest-projected lineup each week.">
              <DataTable dense initialSort={{ key: 'over', dir: 'desc' }} rows={projTeams} columns={[
                { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
                { key: 'proj', header: 'Projected', render: (r) => fmt(r.projectedStarters, 0), sort: (r) => r.projectedStarters, align: 'right' },
                { key: 'act', header: 'Actual', render: (r) => fmt(r.actualStarters, 0), sort: (r) => r.actualStarters, align: 'right' },
                { key: 'over', header: 'Over / under', render: (r) => <Delta v={r.overUnder} d={0} />, sort: (r) => r.overUnder, align: 'right' },
                { key: 'fol', header: 'Followed projections', render: (r) => <span>{fmt(r.projLineupActual, 0)} <Delta v={r.projLineupActual - r.actual} d={0} /></span>, sort: (r) => r.projLineupActual - r.actual, align: 'right' },
                { key: 'ag', header: 'Starts vs. proj.', title: 'Starters who were not in the highest-projected lineup', render: (r) => r.againstProjection, sort: (r) => r.againstProjection, align: 'right' },
              ]} />
            </Card>
            <Card title="Projected vs actual, every starter-week" subtitle={`Above the line = outperformed projection. ${projStarters.length} starter-weeks${projTeam === 'all' ? '' : ` for ${tn(a, projTeam)}`}.`}>
              <Chart height={340} option={{
                grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
                xAxis: { type: 'value', name: 'Projected', nameLocation: 'middle', nameGap: 26, ...axis() },
                yAxis: { type: 'value', name: 'Actual', ...axis() },
                tooltip: { formatter: (p: unknown) => { const q = (p as { data: { value: [number, number]; name: string } }).data; return `${q.name}<br/>Projected ${fmt(q.value[0])} · Actual ${fmt(q.value[1])}`; } },
                series: [
                  { type: 'line', data: [[0, 0], [40, 40]], symbol: 'none', silent: true, lineStyle: { color: MUTED, type: 'dashed', width: 1 }, tooltip: { show: false } },
                  { type: 'scatter', symbolSize: 5, large: true, itemStyle: { color: SERIES[0], opacity: 0.55 }, data: projStarters.map((r) => ({ value: [+r.projected.toFixed(1), +r.actual.toFixed(1)], name: `${playerOf(d, r.playerId).name} · W${r.week}` })) },
                ],
              }} />
            </Card>
          </Grid>
          <Grid>
            <Card title="Biggest overperformers" subtitle={`Starters (3+ starts) with the most points above projection. Over 150% / Under 50% count the starts where he beat or fell short of his projection by that much.${posNote}`}>
              <DataTable dense limit={8} rows={[...aggregated].sort((x, y) => y.diff - x.diff)} columns={[
                { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.id} /> },
                { key: 'n', header: 'Starts', render: (r) => r.n, align: 'right' },
                { key: 'proj', header: 'Proj', render: (r) => fmt(r.projected, 0), align: 'right' },
                { key: 'act', header: 'Actual', render: (r) => fmt(r.actual, 0), align: 'right' },
                { key: 'd', header: 'Diff', render: (r) => <Delta v={r.diff} d={0} />, align: 'right' },
                { key: 'o', header: 'Over 150%', title: 'Starts where he scored more than 150% of his projection', render: (r) => r.over150, sort: (r) => r.over150, align: 'right' },
                { key: 'u', header: 'Under 50%', title: 'Starts where he scored less than 50% of his projection', render: (r) => r.under50, sort: (r) => r.under50, align: 'right' },
              ]} />
            </Card>
            <Card title="Biggest underperformers" subtitle={`Starters (3+ starts) with the most points below projection. Over 150% / Under 50% count the starts where he beat or fell short of his projection by that much.${posNote}`}>
              <DataTable dense limit={8} rows={[...aggregated].sort((x, y) => x.diff - y.diff)} columns={[
                { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.id} /> },
                { key: 'n', header: 'Starts', render: (r) => r.n, align: 'right' },
                { key: 'proj', header: 'Proj', render: (r) => fmt(r.projected, 0), align: 'right' },
                { key: 'act', header: 'Actual', render: (r) => fmt(r.actual, 0), align: 'right' },
                { key: 'd', header: 'Diff', render: (r) => <Delta v={r.diff} d={0} />, align: 'right' },
                { key: 'o', header: 'Over 150%', title: 'Starts where he scored more than 150% of his projection', render: (r) => r.over150, sort: (r) => r.over150, align: 'right' },
                { key: 'u', header: 'Under 50%', title: 'Starts where he scored less than 50% of his projection', render: (r) => r.under50, sort: (r) => r.under50, align: 'right' },
              ]} />
            </Card>
          </Grid>
        </>
      )}
    </div>
  );
}
