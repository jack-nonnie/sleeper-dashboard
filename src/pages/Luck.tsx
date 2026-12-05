import { sortStandings } from '../analytics/standings';
import { fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { heatmap } from '../components/charts';
import { Card, DataTable, Delta, Grid, Hover, Note, TeamLabel } from '../components/ui';
import type { GameRef } from '../analytics/standings';
import { tn, useDash } from '../state';
import { BAD, GOOD, MUTED, RED_GREEN, SERIES, TEXT, TEXT_2 } from '../theme';

const short = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);

export default function Luck() {
  const { a } = useDash();
  const { d } = a;
  const st = a.standings;
  if (!st.length || !st[0].games) return <Note>No completed games yet for this scope.</Note>;
  const byLuck = [...st].sort((x, y) => y.luck - x.luck);
  const sw = a.swap;
  const names = sw.ids.map((id) => tn(a, id));

  // Schedule luck: actual wins minus the average wins this team would have had with every other team's schedule.
  const schedLuck = a.scheduleLuck;
  /** Hover text naming the schedule(s) behind a best/worst record. */
  const whose = (label: string, wins: number, ids: number[]) =>
    ids.length === 1
      ? `${label}: ${fmt(wins, 1)} wins, on ${tn(a, ids[0])}'s schedule`
      : `${label}: ${fmt(wins, 1)} wins, on any of these ${ids.length} schedules:\n${ids.map((id) => `• ${tn(a, id)}`).join('\n')}`;
  const maxW = sw.games;
  /** Hover text listing each game: week, result, score and opponent. */
  const gameList = (label: string, games: GameRef[]) =>
    games.length
      ? `${label} (${games.length}):\n${games.map((g) => `Wk ${g.week}: ${g.result} ${fmt(g.pts, 2)}–${fmt(g.oppPts, 2)} vs ${tn(a, g.opp)}`).join('\n')}`
      : undefined;
  const record = (w: number, l: number, games: GameRef[]) => {
    const t = games.filter((g) => g.result === 'T').length;
    return `${w}-${l}${t ? `-${t}` : ''}`;
  };

  const seedBy = (name: string, key: (r: (typeof st)[number]) => number) => {
    const order = sortStandings(st.map((s) => ({ ...s, w: key(s), t: 0 }))).map((s) => s.rosterId);
    return { name, rank: new Map(order.map((id, i) => [id, i + 1])) };
  };
  const seeds = [
    seedBy('Actual record', (s) => s.w + s.t / 2),
    seedBy('Points for', (s) => s.pf),
    seedBy('Expected wins', (s) => s.expW),
    { name: 'Perfect-lineup wins', rank: new Map(sortStandings(a.lineupSummary.map((l) => ({ id: l.rosterId, w: l.perfectW, t: 0, pf: l.optimal }))).map((r, i) => [r.id, i + 1])) },
  ];

  return (
    <div className="space-y-4">
      <Grid>
        <Card title="Luck vs skill" subtitle="X: how often you'd win against everyone every week (all-play win %). Y: your actual win %. Above the line = lucky, below = unlucky.">
          <Chart height={380} option={{
            grid: { left: 28, right: 90, top: 16, bottom: 28, containLabel: true },
            xAxis: { type: 'value', name: 'All-play win %', nameLocation: 'middle', nameGap: 28, min: 0, max: 1, ...axis({ axisLabel: { formatter: (v: number) => pct(v), color: TEXT_2 } }) },
            yAxis: { type: 'value', name: 'Actual win %', nameLocation: 'middle', nameGap: 46, min: 0, max: 1, ...axis({ axisLabel: { formatter: (v: number) => pct(v), color: TEXT_2 } }) },
            tooltip: { formatter: (p: unknown) => { const q = (p as { value: [number, number, string, number] }).value; return `${q[2]}<br/>All-play ${pct(q[0], 1)} · Actual ${pct(q[1], 1)}<br/>Luck ${q[3] > 0 ? '+' : ''}${q[3].toFixed(2)} wins`; } },
            series: [
              { type: 'line', data: [[0, 0], [1, 1]], symbol: 'none', silent: true, lineStyle: { color: MUTED, type: 'dashed', width: 1 }, tooltip: { show: false } },
              {
                type: 'scatter', symbolSize: 13, itemStyle: { color: SERIES[0], borderColor: '#191919', borderWidth: 2 },
                data: st.map((s) => ({
                  value: [s.expW / s.weekly.length, (s.w + s.t / 2) / Math.max(1, s.games), tn(a, s.rosterId), s.luck],
                  // Label only the clear outliers; the crowded middle is readable via the hover tooltip.
                  label: { show: Math.abs(s.luck) >= 1 },
                })),
                label: { show: true, position: 'right', color: TEXT_2, fontSize: 10, formatter: (p: unknown) => short((p as { value: [number, number, string] }).value[2]) },
                labelLayout: { moveOverlap: 'shiftY' },
              },
            ],
          }} />
        </Card>
        <Card title="Wins vs expected wins" subtitle="Expected wins = share of the league you outscored each week, summed. The gap is luck (schedule and matchup variance).">
          <Chart height={380} option={{
            legend: { data: ['Actual wins', 'Expected wins'] },
            grid: { left: 24, right: 16, top: 36, bottom: 8, containLabel: true },
            xAxis: { type: 'category', data: byLuck.map((s) => short(tn(a, s.rosterId))), ...axis({ axisLabel: { color: TEXT_2, rotate: 35, fontSize: 10, interval: 0 } }) },
            yAxis: { type: 'value', ...axis() },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            series: [
              { name: 'Actual wins', type: 'bar', barGap: '10%', itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] }, data: byLuck.map((s) => s.w + s.t / 2) },
              { name: 'Expected wins', type: 'bar', itemStyle: { color: SERIES[1], borderRadius: [4, 4, 0, 0] }, data: byLuck.map((s) => +s.expW.toFixed(2)) },
            ],
          }} />
        </Card>
      </Grid>

      <Card title="Luck index" subtitle="Actual wins minus expected wins. ▲ lucky, ▼ unlucky.">
        <Chart height={Math.max(220, byLuck.length * 26)} option={{
          grid: { left: 8, right: 48, top: 8, bottom: 8, containLabel: true },
          xAxis: { type: 'value', ...axis() },
          yAxis: { type: 'category', inverse: true, data: byLuck.map((s) => tn(a, s.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
          series: [{
            type: 'bar', barWidth: 12,
            data: byLuck.map((s) => ({ value: s.luck, itemStyle: { color: s.luck >= 0 ? GOOD : BAD, borderRadius: s.luck >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
            label: { show: true, color: TEXT_2, position: 'right', formatter: (p: unknown) => { const v = (p as { value: number }).value; return `${v >= 0 ? '▲ +' : '▼ '}${v.toFixed(1)}`; } },
          }],
        }} />
      </Card>

      <Grid>
        <Card title="Schedule swap" subtitle={`Rows: team. Columns: whose schedule they'd play. Cell = wins out of ${maxW}: green is more wins, red is fewer, gray is .500. The outlined diagonal is each team's real record.`}>
          <Chart height={Math.max(360, names.length * 34 + 90)} option={heatmap({
            xs: names.map(short), ys: names, min: 0, max: maxW, colors: RED_GREEN, xLabelRotate: 40,
            cells: sw.wins.flatMap((row, y) => row.map((v, x) => [x, y, v] as [number, number, number])),
            label: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)),
            tip: (c, x, y) => `<b>${y}</b> with <b>${x}</b>'s schedule<br/>${c[2]} wins${c[0] === c[1] ? ' (actual)' : ''}`,
            outline: (c) => c[0] === c[1],
          })} />
        </Card>
        <Card title="Schedule luck" subtitle="Actual wins vs the average wins each team would have against all other schedules. Hover a Best or Worst value to see whose schedule would give that record.">
          <DataTable
            initialSort={{ key: 'luck', dir: 'desc' }}
            rows={schedLuck}
            columns={[
              { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
              { key: 'act', header: 'Actual W', render: (r) => fmt(r.actual, 1), sort: (r) => r.actual, align: 'right' },
              { key: 'avg', header: 'Avg schedule W', render: (r) => fmt(r.avgOther, 1), sort: (r) => r.avgOther, align: 'right' },
              { key: 'best', header: 'Best', title: 'Hover a value to see whose schedule gives it', render: (r) => <Hover title={whose('Best case', r.best, r.bestIds)}>{fmt(r.best, 1)}</Hover>, sort: (r) => r.best, align: 'right' },
              { key: 'worst', header: 'Worst', title: 'Hover a value to see whose schedule gives it', render: (r) => <Hover title={whose('Worst case', r.worst, r.worstIds)}>{fmt(r.worst, 1)}</Hover>, sort: (r) => r.worst, align: 'right' },
              { key: 'luck', header: 'Schedule luck', render: (r) => <Delta v={r.luck} />, sort: (r) => r.luck, align: 'right' },
            ]}
          />
        </Card>
      </Grid>

      <Grid cols={1}>
        <Card title="Close games, blowouts & the median" subtitle="Close = decided by 5 points or fewer. Blowout = 30+. Hover a close or blowout record to see each game, its score and the opponent. Median record = what your weekly score would do against the league median.">
          <DataTable
            initialSort={{ key: 'close', dir: 'desc' }}
            rows={st}
            columns={[
              { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
              { key: 'close', header: 'Close', title: 'Decided by 5 points or fewer. Hover a record to see the games.', render: (r) => <Hover title={gameList('Close games', r.closeGames)}>{record(r.closeW, r.closeL, r.closeGames)}</Hover>, sort: (r) => r.closeW - r.closeL, align: 'right' },
              { key: 'blow', header: 'Blowouts', title: 'Decided by 30 points or more. Hover a record to see the games.', render: (r) => <Hover title={gameList('Blowouts', r.blowouts)}>{record(r.blowW, r.blowL, r.blowouts)}</Hover>, sort: (r) => r.blowW - r.blowL, align: 'right' },
              { key: 'med', header: 'vs Median', render: (r) => `${r.medianW}-${r.medianL}`, sort: (r) => r.medianW, align: 'right' },
              { key: 'hl', header: 'High score in a loss', render: (r) => (r.highLoss == null ? '–' : fmt(r.highLoss)), sort: (r) => r.highLoss ?? 0, align: 'right' },
              { key: 'lw', header: 'Low score in a win', render: (r) => (r.lowWin == null ? '–' : fmt(r.lowWin)), sort: (r) => -(r.lowWin ?? 999), align: 'right' },
              { key: 'sw', header: 'Streaks', render: (r) => `W${r.longestWin} / L${r.longestLoss}`, align: 'right', title: 'Longest win / loss streak' },
            ]}
          />
        </Card>
        <Card title="Alternate standings" subtitle="Seeds if the league were ranked by different measures. A big gap between your actual seed and the rest means the record is flattering or harsh.">
          <DataTable
            rows={sortStandings(st)}
            columns={[
              { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
              ...seeds.map((s, i) => ({
                key: s.name,
                header: s.name,
                align: 'right' as const,
                sort: (r: (typeof st)[number]) => -(s.rank.get(r.rosterId) ?? 99),
                render: (r: (typeof st)[number]) => {
                  const rank = s.rank.get(r.rosterId) ?? 0;
                  const diff = (seeds[0].rank.get(r.rosterId) ?? 0) - rank;
                  return <span>{rank}{i > 0 && diff !== 0 && <span className={`ml-1 text-xs ${diff > 0 ? 'text-[var(--good)]' : 'text-[var(--bad)]'}`}>{diff > 0 ? '▲' : '▼'}{Math.abs(diff)}</span>}</span>;
                },
              })),
            ]}
          />
        </Card>
      </Grid>
    </div>
  );
}
