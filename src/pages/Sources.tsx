import { useMemo, useState } from 'react';
import { SOURCES } from '../analytics/acquisition';
import { fmt, pct, sum } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { Card, DataTable, Empty, Grid, Note, PlayerLabel, Segmented, TeamLabel } from '../components/ui';
import { SOURCE_LABEL, type Source } from '../data/model';
import { tn, useDash } from '../state';
import { SOURCE_COLOR, TEXT } from '../theme';

export default function Sources() {
  const { a } = useDash();
  const { d } = a;
  const splits = a.splits;
  const used = SOURCES.filter((s) => splits.some((x) => x.points[s] > 0));
  const [filter, setFilter] = useState<Source | 'all'>('all');
  const [teamId, setTeamId] = useState<number | 'all'>('all');
  const rows = useMemo(
    () => a.decisions.players.filter((p) => (p.starts > 0 || p.wrongBenches > 0)
      && (filter === 'all' || p.source === filter) && (teamId === 'all' || p.rosterId === teamId)),
    [a, filter, teamId],
  );
  if (!a.starts.length) return <Note>No scored weeks yet.</Note>;
  const order = [...splits].sort((x, y) => (y.points.draft / (y.totalPoints || 1)) - (x.points.draft / (x.totalPoints || 1)));
  const names = order.map((s) => tn(a, s.rosterId));
  const leagueTotal = sum(splits.map((s) => s.totalPoints));
  const leagueStarts = sum(splits.map((s) => s.totalStarts));

  const stacked = (kind: 'points' | 'starts') => ({
    legend: { data: used.map((s) => SOURCE_LABEL[s]) },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: { type: 'value' as const, max: 1, ...axis({ axisLabel: { color: '#9c9c9c', formatter: (v: number) => pct(v) } }) },
    yAxis: { type: 'category' as const, inverse: true, data: names, ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
    tooltip: {
      trigger: 'axis' as const, axisPointer: { type: 'shadow' as const },
      formatter: (ps: unknown) => {
        const arr = ps as { axisValue: string; seriesName: string; dataIndex: number; marker: string }[];
        const row = order[arr[0].dataIndex];
        return `<b>${arr[0].axisValue}</b><br/>` + used.map((s) => {
          const v = row[kind][s];
          const tot = kind === 'points' ? row.totalPoints : row.totalStarts;
          return v ? `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${SOURCE_COLOR[s]};margin-right:6px"></span>${SOURCE_LABEL[s]}: ${kind === 'points' ? fmt(v) : v} (${pct(v / (tot || 1), 1)})<br/>` : '';
        }).join('');
      },
    },
    series: used.map((s) => ({
      name: SOURCE_LABEL[s], type: 'bar' as const, stack: 'x', barWidth: 14,
      itemStyle: { color: SOURCE_COLOR[s], borderColor: '#191919', borderWidth: 1 },
      data: order.map((r) => { const tot = kind === 'points' ? r.totalPoints : r.totalStarts; return tot ? +(r[kind][s] / tot).toFixed(4) : 0; }),
    })),
  });

  return (
    <div className="space-y-4">
      <Note>
        A starter's source is how that team <i>acquired</i> him: the latest completed add to that roster (draft pick, waiver claim, free-agent pickup, or trade) at or before the week he started. Failed claims never count. Only starters' points are counted.
      </Note>
      <Grid>
        <Card title="Share of points scored, by source" subtitle="Where each team's starter points came from.">
          <Chart height={Math.max(320, order.length * 30 + 50)} option={stacked('points')} />
        </Card>
        <Card title="Share of starts, by source" subtitle="Same split, counting each player-week started.">
          <Chart height={Math.max(320, order.length * 30 + 50)} option={stacked('starts')} />
        </Card>
      </Grid>

      <Card title="League-wide" subtitle="Points per start is a quick way to see whether waiver and trade players outperform the draft.">
        <DataTable
          rows={used.map((s) => {
            const pts = sum(splits.map((x) => x.points[s]));
            const st = sum(splits.map((x) => x.starts[s]));
            return { s, pts, st };
          })}
          columns={[
            { key: 's', header: 'Source', render: (r) => <span className="inline-flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SOURCE_COLOR[r.s] }} />{SOURCE_LABEL[r.s]}</span> },
            { key: 'pts', header: 'Points', render: (r) => fmt(r.pts), sort: (r) => r.pts, align: 'right' },
            { key: 'share', header: 'Share', render: (r) => pct(r.pts / (leagueTotal || 1), 1), sort: (r) => r.pts, align: 'right' },
            { key: 'st', header: 'Starts', render: (r) => r.st, sort: (r) => r.st, align: 'right' },
            { key: 'sshare', header: 'Start share', render: (r) => pct(r.st / (leagueStarts || 1), 1), sort: (r) => r.st, align: 'right' },
            { key: 'pps', header: 'Pts / start', render: (r) => fmt(r.pts / (r.st || 1)), sort: (r) => r.pts / (r.st || 1), align: 'right' },
          ]}
        />
      </Card>

      <Card
        title="Top contributors"
        subtitle="Started points per player for the team that rostered him (a traded player counts separately for each team). Wrong starts / wrongly benched compare each week's lineup with that team's perfect lineup (flex slots included, so counts can exceed the same-position bad starts on the Lineups tab); ties go to the manager."
        right={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--text-2)]">
              Team
              <select
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)]"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                aria-label="Filter top contributors by team"
              >
                <option value="all">All teams</option>
                {d.teams.map((t) => <option key={t.rosterId} value={t.rosterId}>{t.name}</option>)}
              </select>
            </label>
            <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, ...used.map((s) => ({ value: s, label: SOURCE_LABEL[s] }))]} />
          </div>
        }
      >
        {rows.length === 0 ? <Empty>No players for this selection.</Empty> : <DataTable key={`${filter}-${teamId}`} dense limit={15} initialSort={{ key: 'pts', dir: 'desc' }} rows={rows} columns={[
          { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
          { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} /> },
          { key: 's', header: 'Source', render: (r) => SOURCE_LABEL[r.source] },
          { key: 'pts', header: 'Started pts', render: (r) => fmt(r.points), sort: (r) => r.points, align: 'right' },
          { key: 'n', header: 'Starts', render: (r) => r.starts, sort: (r) => r.starts, align: 'right' },
          { key: 'pps', header: 'Pts/start', render: (r) => (r.starts ? fmt(r.points / r.starts) : '–'), sort: (r) => (r.starts ? r.points / r.starts : -1), align: 'right' },
          { key: 'ws', header: 'Wrong starts', title: 'Weeks he was started although he was not in that team\'s perfect lineup', render: (r) => r.wrongStarts, sort: (r) => r.wrongStarts, align: 'right' },
          { key: 'wb', header: 'Wrongly benched', title: 'Weeks he sat on the bench although he was in that team\'s perfect lineup', render: (r) => r.wrongBenches, sort: (r) => r.wrongBenches, align: 'right' },
        ]} />}
      </Card>
    </div>
  );
}
