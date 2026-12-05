import { useMemo, useState } from 'react';
import { swapLeaders } from '../analytics/lineups';
import { fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { heatmap } from '../components/charts';
import { Card, DataTable, Delta, Empty, Grid, Note, PlayerLabel, Select, Stat, TeamLabel } from '../components/ui';
import { playerOf } from '../data/model';
import { tn, useDash } from '../state';
import { MUTED, RED_GREEN, SERIES, TEXT } from '../theme';

const short = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);

export default function Lineups() {
  const { a } = useDash();
  const { d } = a;
  const ls = a.lineupSummary;
  // Team filter for the three start/sit lists below (hooks must run before the early return).
  const [teamId, setTeamId] = useState<number | 'all'>('all');
  const decisions = useMemo(
    () => (teamId === 'all' ? a.swaps : a.swaps.filter((s) => s.rosterId === teamId)),
    [a, teamId],
  );
  const leaders = useMemo(() => swapLeaders(decisions), [decisions]);
  if (!a.lineups.length) return <Note>No scored weeks yet.</Note>;
  const byEff = [...ls].sort((x, y) => y.actual - x.actual);
  const weeks = a.weeks;
  const bySwap = [...decisions].sort((x, y) => y.diff - x.diff).slice(0, 15);
  const decisionCost = decisions.reduce((n, s) => n + s.diff, 0);
  const totalCost = ls.reduce((n, s) => n + s.swapCost, 0);
  const worst = [...ls].sort((x, y) => y.left - x.left)[0];
  const flipsAll = [...ls].sort((x, y) => y.flips - x.flips)[0];

  return (
    <div className="space-y-4">
      <Grid cols={3}>
        <Stat label="Most points left on the table" value={fmt(worst.left)} sub={tn(a, worst.rosterId)} tone="bad" />
        <Stat label="Most losses a perfect lineup would have flipped" value={flipsAll.flips} sub={tn(a, flipsAll.rosterId)} />
        <Stat label="Same-position bad starts, league-wide" value={a.swaps.length} sub={`${fmt(totalCost)} points lost to benching a better same-position player`} />
      </Grid>

      <Card title="If everyone started their perfect roster" subtitle="Each team's best possible lineup each week (respecting flex slots) vs. the opponent's actual score. Flips = actual losses/ties your own perfect lineup turns into wins. Both-perfect flip = net wins gained or lost if both sides were perfect, so it can be negative.">
        <DataTable
          initialSort={{ key: 'perfect', dir: 'desc' }}
          rows={ls}
          columns={[
            { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
            { key: 'actual', header: 'Actual', render: (r) => `${r.actualW}-${r.actualL}${r.actualT ? `-${r.actualT}` : ''}`, sort: (r) => r.actualW + r.actualT / 2, align: 'right' },
            { key: 'perfect', header: 'Perfect roster', render: (r) => `${r.perfectW}-${r.perfectL}${r.perfectT ? `-${r.perfectT}` : ''}`, sort: (r) => r.perfectW + r.perfectT / 2, align: 'right' },
            { key: 'flips', header: 'Flips', render: (r) => r.flips, sort: (r) => r.flips, align: 'right' },
            { key: 'both', header: 'Both perfect', title: 'Both teams start perfect lineups', render: (r) => `${r.bothW}-${r.bothL}${r.bothT ? `-${r.bothT}` : ''}`, sort: (r) => r.bothW + r.bothT / 2, align: 'right' },
            { key: 'bflip', header: 'Both-perfect flip', title: 'Wins gained (+) or lost (-) if both teams started perfect lineups every week, compared with the real record. Can be negative: when the opponent is perfect too, you can lose games you actually won.', render: (r) => <Delta v={r.bothFlip} d={Number.isInteger(r.bothFlip) ? 0 : 1} />, sort: (r) => r.bothFlip, align: 'right' },
            { key: 'pf', header: 'PF', render: (r) => fmt(r.actual), sort: (r) => r.actual, align: 'right' },
            { key: 'opt', header: 'Perfect PF', render: (r) => fmt(r.optimal), sort: (r) => r.optimal, align: 'right' },
            { key: 'left', header: 'Left on table', render: (r) => fmt(r.left), sort: (r) => r.left, align: 'right' },
            { key: 'eff', header: 'Efficiency', render: (r) => pct(r.efficiency, 1), sort: (r) => r.efficiency, align: 'right' },
          ]}
        />
      </Card>

      <Grid>
        <Card title="Actual vs perfect points" subtitle="Blue = what they scored. Gray = extra points available from their own roster.">
          <Chart height={Math.max(300, ls.length * 28)} option={{
            legend: { data: ['Scored', 'Left on the table'] },
            grid: { left: 8, right: 24, top: 32, bottom: 8, containLabel: true },
            xAxis: { type: 'value', ...axis() },
            yAxis: { type: 'category', inverse: true, data: byEff.map((s) => tn(a, s.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            series: [
              { name: 'Scored', type: 'bar', stack: 'p', barWidth: 12, itemStyle: { color: SERIES[0], borderColor: '#191919', borderWidth: 1 }, data: byEff.map((s) => +s.actual.toFixed(1)) },
              { name: 'Left on the table', type: 'bar', stack: 'p', itemStyle: { color: MUTED, borderRadius: [0, 4, 4, 0], borderColor: '#191919', borderWidth: 1 }, data: byEff.map((s) => +s.left.toFixed(1)) },
            ],
          }} />
        </Card>
        <Card title="Lineup efficiency by week" subtitle="Actual ÷ perfect points. Green = close to a perfect lineup, red = left a lot on the bench, gray = in between.">
          <Chart height={Math.max(300, ls.length * 28 + 70)} option={heatmap({
            xs: weeks.map((w) => `W${w}`), ys: d.teams.map((t) => t.name),
            min: 0.75, max: 1, colors: RED_GREEN,
            cells: d.teams.flatMap((t, y) => weeks.map((w, x) => {
              const r = a.lineups.find((l) => l.week === w && l.rosterId === t.rosterId);
              return [x, y, r ? +r.efficiency.toFixed(3) : null, r ? `${Math.round(r.efficiency * 100)}` : ''] as [number, number, number | null, string];
            })),
            tip: (c, x, y) => `<b>${y}</b> · ${x}<br/>Efficiency ${c[2] != null ? pct(c[2], 1) : '–'}`,
          })} />
        </Card>
      </Grid>

      <Card title="Start/sit report" subtitle="Bad start = a bench player scored more than a starter at the same position that week. Each bench player is paired with at most one starter, so points lost are not double counted.">
        <DataTable
          initialSort={{ key: 'cost', dir: 'desc' }}
          rows={ls}
          columns={[
            { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
            { key: 'bad', header: 'Bad starts', render: (r) => r.badStarts, sort: (r) => r.badStarts, align: 'right' },
            { key: 'cost', header: 'Points lost', render: (r) => fmt(r.swapCost), sort: (r) => r.swapCost, align: 'right' },
            { key: 'per', header: 'Per bad start', render: (r) => (r.badStarts ? fmt(r.swapCost / r.badStarts) : '–'), sort: (r) => (r.badStarts ? r.swapCost / r.badStarts : 0), align: 'right' },
            { key: 'bench', header: 'Bench points', render: (r) => fmt(r.benchPoints), sort: (r) => r.benchPoints, align: 'right' },
            { key: 'zero', header: '0-pt starters', title: 'Starters who scored exactly 0 (bye week, inactive or injured)', render: (r) => r.zeroStarters, sort: (r) => r.zeroStarters, align: 'right' },
            { key: 'empty', header: 'Empty slots', render: (r) => r.emptySlots, sort: (r) => r.emptySlots, align: 'right' },
          ]}
        />
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div>
          <h2 className="text-base font-semibold">Start/sit decisions</h2>
          <p className="text-xs text-[var(--text-2)]">
            {teamId === 'all' ? 'All teams' : tn(a, teamId)}: {decisions.length} bad {decisions.length === 1 ? 'start' : 'starts'}, {fmt(decisionCost)} points lost
          </p>
        </div>
        <Select label="Team" value={teamId} onChange={setTeamId} options={[{ value: 'all' as const, label: 'All teams' }, ...d.teams.map((t) => ({ value: t.rosterId as number | 'all', label: t.name }))]} />
      </div>
      <Grid cols={2}>
        <Card title="Benched when they should have started" subtitle="Players who scored more than the starter they sat behind, most points first.">
          {leaders.benched.length === 0 ? <Empty>No bad starts for this selection.</Empty> : <DataTable key={`b-${teamId}`} dense limit={8} rows={leaders.benched} columns={[
            { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.id} /> },
            { key: 'n', header: 'Times', render: (r) => r.count, align: 'right', sort: (r) => r.count },
            { key: 'pts', header: 'Pts missed', render: (r) => fmt(r.points), align: 'right', sort: (r) => r.points },
          ]} />}
        </Card>
        <Card title="Started when they shouldn't have" subtitle="Starters who got out-scored by a same-position bench player.">
          {leaders.started.length === 0 ? <Empty>No bad starts for this selection.</Empty> : <DataTable key={`s-${teamId}`} dense limit={8} rows={leaders.started} columns={[
            { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.id} /> },
            { key: 'n', header: 'Times', render: (r) => r.count, align: 'right', sort: (r) => r.count },
            { key: 'pts', header: 'Pts cost', render: (r) => fmt(r.points), align: 'right', sort: (r) => r.points },
          ]} />}
        </Card>
      </Grid>
      <Grid cols={1}>
        <Card title="Costliest single decisions" subtitle="Biggest gap between the starter and the bench player.">
          {bySwap.length === 0 ? <Empty>No bad starts for this selection.</Empty> : <DataTable key={`c-${teamId}`} dense rows={bySwap} columns={[
            { key: 'w', header: 'Wk', render: (r) => r.week },
            { key: 't', header: 'Team', render: (r) => short(tn(a, r.rosterId)) },
            { key: 'd', header: 'Started → should have', render: (r) => <span className="text-xs">{playerOf(d, r.startedId).name} ({fmt(r.startedPts)}) → {playerOf(d, r.benchedId).name} ({fmt(r.benchedPts)})</span> },
            { key: 'c', header: 'Cost', render: (r) => fmt(r.diff), align: 'right' },
          ]} />}
        </Card>
      </Grid>
    </div>
  );
}
