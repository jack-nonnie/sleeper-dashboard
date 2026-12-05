import { busts, outscoredByNext, outscoredPrevious, roundStats, steals, teamDrafts, type NeighborComparison, type PickResult } from '../analytics/draft';
import { fmt, pct } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { Card, DataTable, Delta, Empty, Grid, Note, Stat, TeamLabel } from '../components/ui';
import { tn, useDash } from '../state';
import type { SeasonData } from '../data/model';
import { BAD, GOOD, GRID, POS_COLOR, SERIES, SURFACE, TEXT, TEXT_2 } from '../theme';

/** Round.pick label such as 3.07, from the overall pick number. */
const pickLabelFor = (teams: number) => (p: PickResult) => `${p.pick.round}.${String(((p.pick.pickNo - 1) % teams) + 1).padStart(2, '0')}`;

/** First initial + surname, so names fit a board cell. */
const shortName = (n: string) => {
  const parts = n.trim().split(/\s+/);
  const short = parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : n;
  return short.length > 13 ? `${short.slice(0, 12)}…` : short;
};

/** Rounds x draft slots grid (auction drafts fall back to teams x rounds, since they have no pick order). */
function buildBoard(d: SeasonData, rows: PickResult[], auction: boolean, teamsN: number, snake: boolean) {
  const cell = (r: PickResult, x: number, y: number) => ({
    value: [x, y, 1], pick: r,
    itemStyle: { color: POS_COLOR[r.pos] ?? GRID, borderColor: SURFACE, borderWidth: 2, borderRadius: 3 },
  });
  if (auction) {
    return {
      xs: Array.from({ length: Math.max(...rows.map((r) => r.pick.round), 1) }, (_, i) => `R${i + 1}`),
      ys: d.teams.map((t) => t.name),
      cells: rows.map((r) => cell(r, r.pick.round - 1, d.teams.findIndex((t) => t.rosterId === r.pick.rosterId))),
    };
  }
  const slotOf = (r: PickResult) => {
    const s = r.pick.slot;
    if (s >= 1 && s <= teamsN) return s;
    const i = (r.pick.pickNo - 1) % teamsN; // fall back to the pick number
    return snake && r.pick.round % 2 === 0 ? teamsN - i : i + 1;
  };
  const slots = Array.from({ length: teamsN }, (_, i) => i + 1);
  // A slot's column is named after whoever held it at the start of the draft: the round-1 pick, or the slot map.
  const owner = new Map<number, number>();
  for (const [slot, roster] of Object.entries(d.draft?.slot_to_roster_id ?? {})) owner.set(Number(slot), roster);
  for (const r of rows) if (r.pick.round === 1 && !owner.has(slotOf(r))) owner.set(slotOf(r), r.pick.rosterId);
  const name = (rosterId: number | undefined) => d.teams.find((t) => t.rosterId === rosterId)?.name;
  const rounds = Math.max(...rows.map((r) => r.pick.round), 1);
  return {
    xs: slots.map((s) => `${s}. ${name(owner.get(s)) ?? `Slot ${s}`}`),
    ys: Array.from({ length: rounds }, (_, i) => `R${i + 1}`),
    cells: rows.map((r) => cell(r, slotOf(r) - 1, r.pick.round - 1)),
  };
}

export default function Draft() {
  const { a } = useDash();
  const { d } = a;
  if (!a.draft.length) return <Note>No draft data for this league (the draft hasn't happened or wasn't run on Sleeper).</Note>;
  const rows = a.draft;
  const rounds = roundStats(rows);
  const teams = teamDrafts(d, rows);
  const posList = [...new Set(rows.map((r) => r.pos))].filter((p) => POS_COLOR[p]);
  const auction = d.draft?.type === 'auction';
  const topSteals = steals(rows, 10);
  const topBusts = busts(rows, 10);
  const bestRound = [...rounds].sort((x, y) => y.avgPoints - x.avgPoints)[0];
  const bestTeam = [...teams].sort((x, y) => y.grade - x.grade)[0];
  const worstTeam = [...teams].sort((x, y) => x.grade - y.grade)[0];
  const teamsN = d.teams.length;
  const pickLabel = pickLabelFor(teamsN);
  const afterRows = outscoredByNext(rows);
  const beforeRows = outscoredPrevious(rows);
  const snake = d.draft?.type === 'snake';
  const board = buildBoard(d, rows, auction, teamsN, snake);

  return (
    <div className="space-y-4">
      <Grid cols={3}>
        <Stat label="Best value round" value={`Round ${bestRound.round}`} sub={`${fmt(bestRound.avgPoints)} avg pts per pick`} />
        <Stat label="Best draft (vs. expectation)" value={<Delta v={bestTeam.grade} d={0} suffix=" pts" />} sub={tn(a, bestTeam.rosterId)} />
        <Stat label="Worst draft (vs. expectation)" value={<Delta v={worstTeam.grade} d={0} suffix=" pts" />} sub={tn(a, worstTeam.rosterId)} />
      </Grid>
      <Note>
        Points are what each drafted player scored for <i>any</i> team in this league{a.statPoints ? ', filled in with full-season stat lines' : ''}. A steal/bust compares a pick to the average of players drafted near him at the same position. Kickers, defenses and keeper picks are left out of the lists.
      </Note>

      <Grid>
        <Card title="Average points by draft round" subtitle="How many points players drafted in each round scored this season, per pick.">
          <Chart height={340} option={{
            grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
            xAxis: { type: 'category', data: rounds.map((r) => `R${r.round}`), ...axis() },
            yAxis: { type: 'value', ...axis() },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps: unknown) => { const p = (ps as { dataIndex: number }[])[0]; const r = rounds[p.dataIndex]; return `<b>Round ${r.round}</b><br/>${fmt(r.avgPoints)} avg pts · ${fmt(r.avgPpg)} per week rostered<br/>${r.picks} picks · ${fmt(r.totalPoints, 0)} total`; } },
            series: [{ type: 'bar', barMaxWidth: 28, itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] }, data: rounds.map((r) => +r.avgPoints.toFixed(1)) }],
          }} />
        </Card>
        <Card title="Points vs. draft position" subtitle="Every pick, colored by position. High dots on the right are late-round gems; low dots on the left are early busts.">
          <Chart height={340} option={{
            legend: { data: posList },
            grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
            xAxis: { type: 'value', name: 'Overall pick', nameLocation: 'middle', nameGap: 26, min: 0, ...axis() },
            yAxis: { type: 'value', name: 'Season points', ...axis() },
            tooltip: { formatter: (p: unknown) => { const q = (p as { data: { pick: PickResult } }).data.pick; return `<b>${q.name}</b> (${q.pos})<br/>Pick ${pickLabel(q)} · ${tn(a, q.pick.rosterId)}<br/>${fmt(q.points)} pts · expected ${fmt(q.expected)}`; } },
            series: posList.map((pos) => ({
              name: pos, type: 'scatter', symbolSize: 8, itemStyle: { color: POS_COLOR[pos], borderColor: SURFACE, borderWidth: 1 },
              data: rows.filter((r) => r.pos === pos).map((r) => ({ value: [r.pick.pickNo, +r.points.toFixed(1)], pick: r })),
            })),
          }} />
        </Card>
      </Grid>

      <Grid>
        <Card title="Points scored as a starter, by draft round" subtitle="Only points from weeks the player was in the starting lineup of the team that drafted him.">
          <Chart height={320} option={{
            grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
            xAxis: { type: 'category', data: rounds.map((r) => `R${r.round}`), ...axis() },
            yAxis: { type: 'value', ...axis() },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps: unknown) => { const r = rounds[(ps as { dataIndex: number }[])[0].dataIndex]; return `<b>Round ${r.round}</b><br/>${fmt(r.startedPoints, 0)} pts as a starter (${fmt(r.startedPoints / (r.picks || 1))} per pick)<br/>${fmt(r.startedPoints / (r.starts || 1))} per start<br/>${r.picks} picks`; } },
            series: [{ type: 'bar', barMaxWidth: 28, itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] }, data: rounds.map((r) => +r.startedPoints.toFixed(1)), label: { show: true, position: 'top', color: TEXT_2, fontSize: 10, formatter: (p: unknown) => fmt((p as { value: number }).value, 0) } }],
          }} />
        </Card>
        <Card title="Starts by draft round" subtitle="Games started for the team that drafted the player, by the round he was taken in.">
          <Chart height={320} option={{
            grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
            xAxis: { type: 'category', data: rounds.map((r) => `R${r.round}`), ...axis() },
            yAxis: { type: 'value', ...axis() },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps: unknown) => { const r = rounds[(ps as { dataIndex: number }[])[0].dataIndex]; return `<b>Round ${r.round}</b><br/>${r.starts} starts (${fmt(r.starts / (r.picks || 1))} per pick)<br/>${r.picks} picks`; } },
            series: [{ type: 'bar', barMaxWidth: 28, itemStyle: { color: SERIES[1], borderRadius: [4, 4, 0, 0] }, data: rounds.map((r) => r.starts), label: { show: true, position: 'top', color: TEXT_2, fontSize: 10 } }],
          }} />
        </Card>
      </Grid>
      <Card title="Starter value by draft round" subtitle="Per round: what the drafted players gave the team that drafted them, counting only weeks they started.">
        <DataTable
          dense
          rows={rounds}
          columns={[
            { key: 'r', header: 'Round', render: (r) => `R${r.round}`, sort: (r) => r.round },
            { key: 'n', header: 'Picks', render: (r) => r.picks, sort: (r) => r.picks, align: 'right' },
            { key: 'sp', header: 'Started pts', render: (r) => fmt(r.startedPoints, 0), sort: (r) => r.startedPoints, align: 'right' },
            { key: 'spp', header: 'Pts / pick', render: (r) => fmt(r.startedPoints / (r.picks || 1)), sort: (r) => r.startedPoints / (r.picks || 1), align: 'right' },
            { key: 'st', header: 'Starts', render: (r) => r.starts, sort: (r) => r.starts, align: 'right' },
            { key: 'stp', header: 'Starts / pick', render: (r) => fmt(r.starts / (r.picks || 1)), sort: (r) => r.starts / (r.picks || 1), align: 'right' },
            { key: 'pps', header: 'Pts / start', render: (r) => (r.starts ? fmt(r.startedPoints / r.starts) : '–'), sort: (r) => (r.starts ? r.startedPoints / r.starts : 0), align: 'right' },
          ]}
        />
      </Card>

      <Grid>
        <Card title="Draft steals" subtitle="Players who out-scored the players drafted around them at the same position.">
          <PickTable rows={topSteals} label={pickLabel} />
        </Card>
        <Card title="Draft busts" subtitle="Early-to-mid picks who scored far below the players drafted around them.">
          <PickTable rows={topBusts} label={pickLabel} />
        </Card>
      </Grid>

      <Grid>
        <Card title="Draft grade by team" subtitle="Sum of (points − expected points) across all of a team's picks.">
          <Chart height={Math.max(260, teams.length * 26)} option={{
            grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
            xAxis: { type: 'value', ...axis() },
            yAxis: { type: 'category', inverse: true, data: [...teams].sort((x, y) => y.grade - x.grade).map((t) => tn(a, t.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            series: [{
              type: 'bar', barWidth: 12,
              data: [...teams].sort((x, y) => y.grade - x.grade).map((t) => ({ value: +t.grade.toFixed(0), itemStyle: { color: t.grade >= 0 ? GOOD : BAD, borderRadius: t.grade >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
              label: { show: true, color: TEXT_2, position: 'right', formatter: (p: unknown) => { const v = (p as { value: number }).value; return `${v >= 0 ? '▲ +' : '▼ '}${v}`; } },
            }],
          }} />
        </Card>
        <Card title="Draft class summary" subtitle="Points for drafter = what those players scored while starting for the team that drafted them. Retained = still on the roster at season end.">
          <DataTable
            initialSort={{ key: 'grade', dir: 'desc' }}
            rows={teams}
            columns={[
              { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
              { key: 'pts', header: 'Class pts', render: (r) => fmt(r.totalPoints, 0), sort: (r) => r.totalPoints, align: 'right' },
              { key: 'for', header: 'Pts for drafter', render: (r) => fmt(r.forDrafter, 0), sort: (r) => r.forDrafter, align: 'right' },
              { key: 'grade', header: 'Grade', render: (r) => <Delta v={r.grade} d={0} />, sort: (r) => r.grade, align: 'right' },
              { key: 'ret', header: 'Retained', render: (r) => pct(r.retained), sort: (r) => r.retained, align: 'right' },
              ...(auction ? [{ key: 'ppd', header: 'Pts / $', render: (r: (typeof teams)[number]) => (r.pointsPerDollar ? fmt(r.pointsPerDollar, 2) : '–'), sort: (r: (typeof teams)[number]) => r.pointsPerDollar ?? 0, align: 'right' as const }] : []),
            ]}
          />
        </Card>
      </Grid>

      <Grid>
        <Card title="Passed by the next three" subtitle="Picks where each of the next three players drafted at the same position scored more than he did, biggest gap first.">
          <NeighborTable rows={afterRows} label={pickLabel} side="next" />
        </Card>
        <Card title="Beat the previous three" subtitle="Picks who scored more than each of the three players drafted just before him at the same position, biggest gap first.">
          <NeighborTable rows={beforeRows} label={pickLabel} side="previous" />
        </Card>
      </Grid>

      <Card title="Draft board" subtitle={auction ? 'Auction drafts have no pick order, so this shows what each team took, round by round.' : `Rounds run top to bottom and draft slots left to right${snake ? ' (even rounds snake back the other way)' : ''}. Each cell is the player taken, colored by position.`}>
        <Chart height={Math.max(300, board.ys.length * (auction ? 30 : 48) + 60)} option={{
          grid: { left: 8, right: 16, top: 34, bottom: 8, containLabel: true },
          xAxis: { type: 'category', position: 'top', data: board.xs, ...axis({ splitLine: { show: false }, axisLabel: { color: TEXT, fontSize: 10, interval: 0, width: 80, overflow: 'truncate' } }) },
          yAxis: { type: 'category', inverse: true, data: board.ys, ...axis({ axisLabel: { color: auction ? TEXT : TEXT_2, fontSize: 11 }, splitLine: { show: false } }) },
          tooltip: { formatter: (p: unknown) => { const q = (p as { data: { pick: PickResult } }).data.pick; return `<b>${q.name}</b> (${q.pos})<br/>Pick ${pickLabel(q)} (#${q.pick.pickNo}) · ${tn(a, q.pick.rosterId)}<br/>${fmt(q.points)} pts`; } },
          series: [{
            type: 'heatmap',
            data: board.cells,
            label: { show: true, formatter: (p: unknown) => { const q = (p as { data: { pick: PickResult } }).data.pick; return `${shortName(q.name)}\n${q.pos}`; }, color: '#fff', fontSize: 10, fontWeight: 600, lineHeight: 13 },
          }],
          visualMap: { show: false, min: 0, max: 1, dimension: 2, inRange: { color: [GRID, GRID] } },
        }} />
      </Card>
    </div>
  );
}

function PickTable({ rows, label }: { rows: PickResult[]; label: (p: PickResult) => string }) {
  const { a } = useDash();
  return (
    <DataTable
      dense
      rows={rows}
      columns={[
        { key: 'p', header: 'Player', render: (r) => <span>{r.name} <span className="text-xs text-[var(--text-2)]">{r.pos}</span></span> },
        { key: 'pick', header: 'Pick', render: (r) => label(r), align: 'right' },
        { key: 't', header: 'Drafted by', render: (r) => <span className="text-xs">{tn(a, r.pick.rosterId)}</span> },
        { key: 'pts', header: 'Pts', render: (r) => fmt(r.points, 0), align: 'right' },
        { key: 'exp', header: 'Expected', render: (r) => fmt(r.expected, 0), align: 'right' },
        { key: 'over', header: 'Diff', render: (r) => <Delta v={r.over} d={0} />, align: 'right' },
      ]}
    />
  );
}

function NeighborTable({ rows, label, side }: { rows: NeighborComparison[]; label: (p: PickResult) => string; side: 'next' | 'previous' }) {
  const { a } = useDash();
  if (!rows.length) return <Empty>No picks match.</Empty>;
  return (
    <DataTable
      dense
      limit={10}
      rows={rows}
      columns={[
        { key: 'p', header: 'Player', render: (r) => <span>{r.pick.name} <span className="text-xs text-[var(--text-2)]">{r.pick.pos}</span></span>, sort: (r) => r.pick.name },
        { key: 'pick', header: 'Pick', render: (r) => label(r.pick), sort: (r) => r.pick.pick.pickNo, align: 'right' },
        { key: 't', header: 'Drafted by', render: (r) => <span className="text-xs">{tn(a, r.pick.pick.rosterId)}</span>, sort: (r) => tn(a, r.pick.pick.rosterId) },
        { key: 'pts', header: 'Pts', render: (r) => fmt(r.pick.points, 0), sort: (r) => r.pick.points, align: 'right' },
        {
          key: 'o', header: side === 'next' ? 'Next three' : 'Previous three', title: 'Season points of each, nearest pick first (hover a value for the player)',
          render: (r) => r.others.map((o, i) => (
            <span key={o.pick.pickNo}>{i ? ' / ' : ''}<span title={`${o.name} · pick ${label(o)}`}>{fmt(o.points, 0)}</span></span>
          )),
          align: 'right',
        },
        { key: 'gap', header: 'Gap', title: side === 'next' ? 'Their average minus his points' : 'His points minus their average', render: (r) => <Delta v={side === 'next' ? -r.margin : r.margin} d={0} />, sort: (r) => r.margin, align: 'right' },
      ]}
    />
  );
}
