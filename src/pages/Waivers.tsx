import { useMemo, useState } from 'react';
import { fmt } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { Card, DataTable, Delta, Grid, Note, PlayerLabel, Select, Stat, TeamLabel } from '../components/ui';
import { playerOf } from '../data/model';
import { tn, useDash } from '../state';
import { MUTED, SERIES, TEXT, TEXT_2 } from '../theme';

export default function Waivers() {
  const { a } = useDash();
  const { d } = a;
  const claims = a.claims;
  const contested = useMemo(() => claims.filter((c) => c.losingBids.length), [claims]);
  const regret = useMemo(
    () => contested.flatMap((c) => c.losingBids.map((l) => ({ claim: c, lose: l }))).sort((x, y) => y.lose.realisticPoints - x.lose.realisticPoints),
    [contested],
  );
  const [wbTeam, setWbTeam] = useState<number | null>(null);
  const [wbPick, setWbPick] = useState(0);
  if (!claims.length) return <Note>No completed waiver or free-agent moves for the selected weeks.</Note>;

  const mvp = [...claims].sort((x, y) => y.startedPoints - x.startedPoints)[0];
  const faabLeague = a.faab.some((f) => f.spent > 0);
  const teams = [...a.faab].sort((x, y) => y.startedPoints - x.startedPoints);
  const regretByTeam = d.teams.map((t) => {
    const mine = regret.filter((r) => r.lose.rosterId === t.rosterId);
    return { rosterId: t.rosterId, bids: mine.length, pts: mine.reduce((n, r) => n + r.lose.realisticPoints, 0), perfect: mine.reduce((n, r) => n + r.lose.perfectLineupPoints, 0), flips: mine.reduce((n, r) => n + r.lose.flipsToWin - r.lose.flipsToLoss, 0) };
  }).filter((r) => r.bids).sort((x, y) => y.pts - x.pts);
  // "Week by week": first the team that lost the bid, then one of its lost bids (biggest realistic gain first).
  const wbTeamId = regretByTeam.some((t) => t.rosterId === wbTeam) ? (wbTeam as number) : regretByTeam[0]?.rosterId;
  const wbBids = regret.filter((r) => r.lose.rosterId === wbTeamId);
  const sel = wbBids[Math.min(wbPick, wbBids.length - 1)];

  return (
    <div className="space-y-4">
      <Grid cols={4}>
        <Stat label="Waiver MVP" value={fmt(mvp.startedPoints, 0)} sub={`${playerOf(d, mvp.playerId).name} → ${tn(a, mvp.rosterId)}`} />
        <Stat label="Claims processed" value={claims.length} sub={`${contested.length} contested`} />
        <Stat label="Most bid on" value={`${[...contested].sort((x, y) => y.losingBids.length - x.losingBids.length)[0]?.losingBids.length + 1 || 1} teams`} sub={contested.length ? playerOf(d, [...contested].sort((x, y) => y.losingBids.length - x.losingBids.length)[0].playerId).name : 'No contested claims'} />
        <Stat label="Biggest missed opportunity" value={regret[0] ? `+${fmt(regret[0].lose.realisticPoints, 0)} pts` : '–'} sub={regret[0] ? `${tn(a, regret[0].lose.rosterId)} · ${playerOf(d, regret[0].claim.playerId).name}` : undefined} />
      </Grid>

      <Card title="Best pickups" subtitle="Points each claimed player produced for the team that picked him up, from the week of the claim onward.">
        <DataTable dense limit={12} step={20} initialSort={{ key: 'pts', dir: 'desc' }} rows={claims} columns={[
          { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
          { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} /> },
          { key: 'w', header: 'Wk', render: (r) => r.txn.leg, sort: (r) => r.txn.leg, align: 'right' },
          { key: 'type', header: 'Type', render: (r) => (r.txn.type === 'waiver' ? 'Waiver' : 'Free agent') },
          { key: 'bid', header: 'Bid', render: (r) => (r.bid == null ? '–' : `$${r.bid}`), sort: (r) => r.bid ?? -1, align: 'right' },
          { key: 'held', header: 'Weeks held', render: (r) => r.weeksHeld, sort: (r) => r.weeksHeld, align: 'right' },
          { key: 'st', header: 'Starts', render: (r) => r.starts, sort: (r) => r.starts, align: 'right' },
          { key: 'cs', header: 'Correct starts', title: 'Weeks he started and was also in that week\'s perfect lineup for the team that picked him up', render: (r) => `${r.correctStarts}/${r.starts}`, sort: (r) => r.correctStarts, align: 'right' },
          { key: 'ib', header: 'Incorrect benches', title: 'Weeks he sat on the bench although he was in that week\'s perfect lineup', render: (r) => r.incorrectBenches, sort: (r) => r.incorrectBenches, align: 'right' },
          { key: 'pts', header: 'Started pts', render: (r) => fmt(r.startedPoints), sort: (r) => r.startedPoints, align: 'right' },
          ...(faabLeague ? [{ key: 'ppd', header: 'Pts / $', title: 'Started points per FAAB dollar paid. N/A when nothing was paid ($0 bids and free-agent pickups).', render: (r: (typeof claims)[number]) => (r.pointsPerDollar == null ? 'N/A' : fmt(r.pointsPerDollar, 2)), sort: (r: (typeof claims)[number]) => r.pointsPerDollar ?? -1, align: 'right' as const }] : []),
        ]} />
      </Card>

      <Grid>
        <Card title="Points from waiver & free-agent moves" subtitle="Total started points produced by each team's pickups.">
          <Chart height={Math.max(260, teams.length * 26)} option={{
            grid: { left: 8, right: 48, top: 8, bottom: 8, containLabel: true },
            xAxis: { type: 'value', ...axis() },
            yAxis: { type: 'category', inverse: true, data: teams.map((t) => tn(a, t.rosterId)), ...axis({ axisLabel: { color: TEXT, fontSize: 11 }, splitLine: { show: false } }) },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            series: [{ type: 'bar', barWidth: 12, itemStyle: { color: SERIES[1], borderRadius: [0, 4, 4, 0] }, data: teams.map((t) => +t.startedPoints.toFixed(0)), label: { show: true, position: 'right', color: TEXT_2 } }],
          }} />
        </Card>
        <Card title={faabLeague ? 'FAAB efficiency' : 'Activity'} subtitle={faabLeague ? 'Dollars spent on winning bids and the started points they bought. Moves is the roster transaction count Sleeper keeps for each team.' : 'Claims, and the roster transaction count Sleeper keeps for each team (Moves).'}>
          <DataTable initialSort={{ key: 'pts', dir: 'desc' }} rows={a.faab} columns={[
            { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
            { key: 'c', header: 'Claims', title: 'Waiver claims and free-agent pickups that went through', render: (r) => r.claims, sort: (r) => r.claims, align: 'right' },
            { key: 'm', header: 'Moves', title: 'Sleeper\'s own count of this team\'s roster transactions this season (taken straight from the roster, so it can include trades and drops, not just claims)', render: (r) => r.moves, sort: (r) => r.moves, align: 'right' },
            ...(faabLeague ? [
              { key: 'sp', header: 'FAAB spent', render: (r: (typeof a.faab)[number]) => `$${r.spent}${r.budget ? ` / $${r.budget}` : ''}`, sort: (r: (typeof a.faab)[number]) => r.spent, align: 'right' as const },
              { key: 'ppd', header: 'Pts per $', render: (r: (typeof a.faab)[number]) => (r.pointsPerDollar == null ? '–' : fmt(r.pointsPerDollar, 2)), sort: (r: (typeof a.faab)[number]) => r.pointsPerDollar ?? 0, align: 'right' as const },
            ] : []),
            { key: 'pts', header: 'Started pts', render: (r) => fmt(r.startedPoints, 0), sort: (r) => r.startedPoints, align: 'right' },
            { key: 'cs', header: 'Correct starts', title: 'Pickup starts (from each claim on) where the player was also in that week\'s perfect lineup, out of all pickup starts', render: (r) => `${r.correctStarts}/${r.starts}`, sort: (r) => r.correctStarts, align: 'right' },
            { key: 'ib', header: 'Incorrect benches', title: 'Weeks a pickup sat on the bench although he was in that week\'s perfect lineup', render: (r) => r.incorrectBenches, sort: (r) => r.incorrectBenches, align: 'right' },
          ]} />
        </Card>
      </Grid>

      {contested.length > 0 && (
        <>
          <Card title="Bidding wars" subtitle="Players that more than one team put a claim on in the same week. Overpay = winning bid minus the best losing bid.">
            <DataTable dense limit={10} step={20} rows={a.wars} columns={[
              { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
              { key: 'w', header: 'Wk', render: (r) => r.leg, sort: (r) => r.leg, align: 'right' },
              { key: 'win', header: 'Winner', render: (r) => <span>{tn(a, r.winner)} <b>${r.winningBid}</b></span> },
              { key: 'lose', header: 'Lost bids', render: (r) => <span className="text-xs text-[var(--text-2)]">{r.bids.map((b) => `${tn(a, b.rosterId)} $${b.bid}`).join(' · ')}</span> },
              { key: 'n', header: 'Bidders', render: (r) => r.bids.length + 1, sort: (r) => r.bids.length, align: 'right' },
              { key: 'm', header: 'Overpay', render: (r) => `$${r.margin}`, sort: (r) => r.margin, align: 'right' },
            ]} />
          </Card>

          <Card title="Bid regret: what the losing bidders missed" subtitle={<>
            For each lost claim, we put the player on the losing team for every week the winner held him. <b>Realistic</b>: only in weeks the winner started him, slotted into the loser's actual lineup (the player they'd have dropped is removed). <b>Perfect lineup</b>: compares the loser's best possible lineup with and without him, every week he was available (so it ignores their real lineup mistakes). <b>Flips</b>: matchups the realistic version would have turned from a loss to a win (net of any turned the other way).
          </>}>
            <DataTable dense limit={12} step={20} rows={regret} columns={[
              { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.claim.playerId} /> },
              { key: 'l', header: 'Lost by', render: (r) => <span>{tn(a, r.lose.rosterId)} <span className="text-xs text-[var(--text-2)]">${r.lose.bid ?? 0}</span></span> },
              { key: 'w', header: 'Won by', render: (r) => <span>{tn(a, r.claim.rosterId)} <span className="text-xs text-[var(--text-2)]">${r.claim.bid ?? 0}</span></span> },
              { key: 'wk', header: 'Wk', render: (r) => r.claim.txn.leg, sort: (r) => r.claim.txn.leg, align: 'right' },
              { key: 'won', header: 'Winner gained', title: "Started points the winner got from him", render: (r) => fmt(r.claim.startedPoints, 0), sort: (r) => r.claim.startedPoints, align: 'right' },
              { key: 'real', header: 'Realistic pts', render: (r) => <Delta v={r.lose.realisticPoints} />, sort: (r) => r.lose.realisticPoints, align: 'right' },
              { key: 'perf', header: 'Perfect-lineup pts', render: (r) => <Delta v={r.lose.perfectLineupPoints} />, sort: (r) => r.lose.perfectLineupPoints, align: 'right' },
              { key: 'flip', header: 'Flips', render: (r) => <Delta v={r.lose.flipsToWin - r.lose.flipsToLoss} d={0} />, sort: (r) => r.lose.flipsToWin - r.lose.flipsToLoss, align: 'right' },
            ]} />
          </Card>

          <Grid>
            <Card title="Regret by team" subtitle="Total realistic points left behind on lost bids.">
              <DataTable dense rows={regretByTeam} columns={[
                { key: 't', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} /> },
                { key: 'b', header: 'Lost bids', render: (r) => r.bids, sort: (r) => r.bids, align: 'right' },
                { key: 'p', header: 'Realistic pts', render: (r) => <Delta v={r.pts} />, sort: (r) => r.pts, align: 'right' },
                { key: 'pl', header: 'Perfect-lineup pts', render: (r) => <Delta v={r.perfect} />, sort: (r) => r.perfect, align: 'right' },
                { key: 'f', header: 'Net flips', render: (r) => <Delta v={r.flips} d={0} />, sort: (r) => r.flips, align: 'right' },
              ]} />
            </Card>
            <Card
              title="Week by week"
              subtitle="Choose a team, then one of the players it lost a bid on, to see how each week would have played out."
              right={
                <div className="flex flex-wrap items-center gap-2">
                  <Select label="Team" value={wbTeamId ?? 0} onChange={(v) => { setWbTeam(v); setWbPick(0); }}
                    options={regretByTeam.map((t) => ({ value: t.rosterId, label: `${tn(a, t.rosterId)} (${t.bids})` }))} />
                  <Select label="Pickup" value={Math.min(wbPick, wbBids.length - 1)} onChange={setWbPick} width={300}
                    options={wbBids.map((r, i) => ({ value: i, label: `${playerOf(d, r.claim.playerId).name} · W${r.claim.txn.leg} · lost to ${tn(a, r.claim.rosterId)}` }))} />
                </div>
              }
            >
              {sel && (
                <>
                  <Chart height={200} option={{
                    legend: { data: ['Actual', 'With player (realistic)', 'Opponent'] },
                    grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
                    xAxis: { type: 'category', data: sel.lose.weeks.map((w) => `W${w.week}`), ...axis() },
                    yAxis: { type: 'value', ...axis() },
                    tooltip: { trigger: 'axis' },
                    series: [
                      { name: 'Actual', type: 'bar', itemStyle: { color: MUTED, borderRadius: [3, 3, 0, 0] }, data: sel.lose.weeks.map((w) => +w.actual.toFixed(1)) },
                      { name: 'With player (realistic)', type: 'bar', itemStyle: { color: SERIES[0], borderRadius: [3, 3, 0, 0] }, data: sel.lose.weeks.map((w) => +w.realistic.toFixed(1)) },
                      { name: 'Opponent', type: 'line', symbolSize: 8, lineStyle: { color: SERIES[1], width: 2 }, itemStyle: { color: SERIES[1], borderColor: '#191919', borderWidth: 2 }, data: sel.lose.weeks.map((w) => (w.opp == null ? null : +w.opp.toFixed(1))) },
                    ],
                  }} />
                  <p className="mt-1 text-xs text-[var(--text-2)]">
                    {sel.lose.weeks.length} weeks available · started by the winner in {sel.lose.weeks.filter((w) => w.winnerStarted).length} · {sel.lose.flipsToWin} loss→win flips, {sel.lose.flipsToLoss} win→loss flips.
                  </p>
                </>
              )}
            </Card>
          </Grid>
        </>
      )}

      <Card title="The one that got away" subtitle="Players a team dropped who then produced the most started points for someone else.">
        <DataTable dense limit={10} step={20} rows={a.gotAway} columns={[
          { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
          { key: 'from', header: 'Dropped by', render: (r) => <TeamLabel d={d} id={r.rosterId} /> },
          { key: 'wk', header: 'Wk', render: (r) => r.dropLeg, sort: (r) => r.dropLeg, align: 'right' },
          { key: 'to', header: 'Then played for', render: (r) => <TeamLabel d={d} id={r.newTeam} /> },
          { key: 'pts', header: 'Started pts after', render: (r) => fmt(r.startedAfter), sort: (r) => r.startedAfter, align: 'right' },
        ]} />
      </Card>
    </div>
  );
}
