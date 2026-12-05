import { useMemo, useState } from 'react';
import { flexSlots, type FlexStart } from '../analytics/flex';
import { fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { Card, DataTable, Grid, Note, Select, Stat, TeamLabel } from '../components/ui';
import { playerOf } from '../data/model';
import { tn, useDash } from '../state';
import { GRID, MUTED, POS_COLOR, SURFACE, TEXT, TEXT_2 } from '../theme';

const posColor = (p: string) => POS_COLOR[p] ?? MUTED;

/** How teams use their flex slot(s): which position, how it paid off, and how it changed week to week. */
export default function FlexSection() {
  const { a } = useDash();
  const { d } = a;
  const slots = useMemo(() => flexSlots(d), [d]);
  const rows = a.flex;
  const teams = a.flexTeams;
  const byPos = a.flexPositions;
  const [slotIndex, setSlotIndex] = useState<number | 'all'>('all');
  const diaryWeeks = a.weeks;

  if (!slots.length) {
    return <Note>This league's lineup has no flex slots, so there is nothing to show here.</Note>;
  }
  if (!rows.length) return <Note>No flex starts in the selected weeks.</Note>;

  const positions = byPos.map((p) => p.pos);
  const mostUsed = byPos[0];
  const bestPos = [...byPos].filter((p) => p.starts >= 5).sort((x, y) => y.avgPoints - x.avgPoints)[0] ?? byPos[0];
  const mostLeft = [...teams].sort((x, y) => y.left - x.left)[0];
  const leastLeft = [...teams].filter((t) => t.starts > 0).sort((x, y) => x.left - y.left)[0];
  const order = [...teams].sort((x, y) => y.points - x.points);

  // Flex diary: a team x week grid coloured by the position started, labelled with his points.
  const diarySlot = slotIndex === 'all' ? slots[0].index : slotIndex;
  const byKey = new Map<string, FlexStart>();
  for (const r of rows) if (r.slotIndex === diarySlot) byKey.set(`${r.rosterId}:${r.week}`, r);
  const diaryTeams = [...d.teams];
  const cells = diaryTeams.flatMap((t, y) => diaryWeeks.flatMap((w, x) => {
    const r = byKey.get(`${t.rosterId}:${w}`);
    return r ? [{ value: [x, y, 1], r, itemStyle: { color: posColor(r.pos), borderColor: SURFACE, borderWidth: 2, borderRadius: 3 } }] : [];
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <h2 className="text-base font-semibold">Flex slots</h2>
        <span className="text-xs text-[var(--text-2)]">{slots.map((s) => s.label).join(' · ')}</span>
      </div>

      <Grid cols={4}>
        <Stat label="Most-used flex position" value={mostUsed.pos} sub={`${pct(mostUsed.share)} of ${rows.length} flex starts`} />
        <Stat label="Best flex position" value={bestPos.pos} sub={`${fmt(bestPos.avgPoints)} pts per start on average`} />
        <Stat label="Flex points left on the bench" value={mostLeft.left > 0 ? `${fmt(mostLeft.left, 0)}` : '0'} sub={`${tn(a, mostLeft.rosterId)} (most)`} tone={mostLeft.left > 0 ? 'bad' : undefined} />
        <Stat label="Sharpest flex manager" value={leastLeft ? `${fmt(leastLeft.left, 0)} left` : '–'} sub={leastLeft ? `${tn(a, leastLeft.rosterId)} · ${pct(leastLeft.bestPickRate)} best picks` : undefined} tone="good" />
      </Grid>

      <Grid>
        <Card title="Who fills the flex?" subtitle="Each team's flex starts by position, as a share of its flex weeks.">
          <Chart height={Math.max(300, order.length * 30 + 50)} option={{
            legend: { data: positions },
            grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
            xAxis: { type: 'value', max: 1, ...axis({ axisLabel: { color: '#9c9c9c', formatter: (v: number) => pct(v) } }) },
            yAxis: { type: 'category', inverse: true, data: order.map((t) => tn(a, t.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: {
              trigger: 'axis', axisPointer: { type: 'shadow' },
              formatter: (ps: unknown) => {
                const arr = ps as { axisValue: string; dataIndex: number }[];
                const t = order[arr[0].dataIndex];
                const lines = positions.filter((p) => t.byPos[p]).map((p) => `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${posColor(p)};margin-right:6px"></span>${p} ${t.byPos[p]} (${pct(t.byPos[p] / (t.starts || 1))})`);
                return `<b>${arr[0].axisValue}</b><br/>${lines.join('<br/>')}<br/><span style="color:${TEXT_2}">${t.starts} flex starts · ${t.switches} position switches</span>`;
              },
            },
            series: positions.map((pos) => ({
              name: pos, type: 'bar', stack: 'x', barWidth: 14, itemStyle: { color: posColor(pos), borderColor: SURFACE, borderWidth: 1 },
              data: order.map((t) => +((t.byPos[pos] ?? 0) / (t.starts || 1)).toFixed(4)),
            })),
          }} />
        </Card>
        <Card title="Flex by position, league-wide" subtitle="Which position the league's managers reach for, and how well it pays. 'Left behind' is what a swap for the best bench option would have added, per start.">
          <DataTable initialSort={{ key: 'n', dir: 'desc' }} rows={byPos} columns={[
            { key: 'pos', header: 'Position', render: (r) => <span className="inline-flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: posColor(r.pos) }} />{r.pos}</span>, sort: (r) => r.pos },
            { key: 'n', header: 'Flex starts', render: (r) => r.starts, sort: (r) => r.starts, align: 'right' },
            { key: 'sh', header: 'Share', render: (r) => pct(r.share, 1), sort: (r) => r.share, align: 'right' },
            { key: 'avg', header: 'Avg pts', render: (r) => fmt(r.avgPoints), sort: (r) => r.avgPoints, align: 'right' },
            { key: 'left', header: 'Left behind', title: 'Average points a swap with the best eligible bench player would have added', render: (r) => fmt(r.avgLeft), sort: (r) => r.avgLeft, align: 'right' },
          ]} />
        </Card>
      </Grid>

      <Card
        title="Flex diary"
        subtitle="One cell per week: the colour is the position started in the flex, the number is his points. Hover for who it was and who sat on the bench."
        right={slots.length > 1 ? <Select label="Slot" value={diarySlot} onChange={setSlotIndex} options={slots.map((s) => ({ value: s.index as number | 'all', label: s.label }))} /> : undefined}
      >
        <div className="mb-2 flex flex-wrap gap-3 text-xs text-[var(--text-2)]">
          {positions.map((p) => <span key={p} className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: posColor(p) }} />{p}</span>)}
        </div>
        <Chart height={Math.max(300, diaryTeams.length * 30 + 50)} option={{
          grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
          xAxis: { type: 'category', position: 'top', data: diaryWeeks.map((w) => `W${w}`), ...axis({ splitLine: { show: false }, axisLabel: { color: TEXT_2, fontSize: 10, interval: 0 } }) },
          yAxis: { type: 'category', inverse: true, data: diaryTeams.map((t) => t.name), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
          tooltip: {
            formatter: (p: unknown) => {
              const r = (p as { data: { r: FlexStart } }).data.r;
              const alt = r.altId && r.left > 0 ? `<br/><span style="color:${TEXT_2}">Bench: ${playerOf(d, r.altId).name} (${playerOf(d, r.altId).pos}) ${fmt(r.altPts)} · ${fmt(r.left)} left behind</span>` : r.altId ? `<br/><span style="color:${TEXT_2}">Best pick over the bench</span>` : '';
              return `<b>${playerOf(d, r.playerId).name}</b> (${r.pos})<br/>${tn(a, r.rosterId)} · W${r.week} · ${fmt(r.points)} pts${alt}`;
            },
          },
          series: [{
            type: 'heatmap', data: cells,
            label: { show: true, color: '#fff', fontSize: 10, fontWeight: 600, formatter: (p: unknown) => fmt((p as { data: { r: FlexStart } }).data.r.points, 0) },
          }],
          visualMap: { show: false, min: 0, max: 1, dimension: 2, inRange: { color: [GRID, GRID] } },
        }} />
      </Card>

      <Card title="Flex efficiency by team" subtitle="Top position is the team's most-used flex position and its share. Switches count weeks the flex position changed from the week before. Left behind = points a swap with the best bench option would have added.">
        <DataTable initialSort={{ key: 'pts', dir: 'desc' }} rows={teams} columns={[
          { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
          { key: 'n', header: 'Flex starts', render: (r) => r.starts, sort: (r) => r.starts, align: 'right' },
          { key: 'top', header: 'Top position', render: (r) => (r.topPos ? <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: posColor(r.topPos) }} />{r.topPos} {pct(r.topShare)}</span> : '–'), sort: (r) => r.topShare, align: 'right' },
          { key: 'sw', header: 'Switches', render: (r) => r.switches, sort: (r) => r.switches, align: 'right' },
          { key: 'avg', header: 'Avg pts', render: (r) => fmt(r.avgPoints), sort: (r) => r.avgPoints, align: 'right' },
          { key: 'pts', header: 'Flex pts', render: (r) => fmt(r.points, 0), sort: (r) => r.points, align: 'right' },
          { key: 'left', header: 'Left behind', render: (r) => fmt(r.left, 0), sort: (r) => r.left, align: 'right' },
          { key: 'best', header: 'Best-pick weeks', title: 'Share of flex starts where no bench player scored more', render: (r) => pct(r.bestPickRate), sort: (r) => r.bestPickRate, align: 'right' },
        ]} />
      </Card>
    </div>
  );
}
