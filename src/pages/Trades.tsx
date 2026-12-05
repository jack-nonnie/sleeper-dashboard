import { useMemo, useState } from 'react';
import type { TradeResult, TradeSide } from '../analytics/trades';
import { fmt } from '../analytics/util';
import { axis, Chart } from '../components/Chart';
import { heatmap } from '../components/charts';
import { Card, DataTable, Delta, Grid, Note, PlayerLabel, Segmented, Stat, TeamLabel } from '../components/ui';
import { tn, useDash } from '../state';
import { BAD, GOOD, TEXT, TEXT_2 } from '../theme';

const GRADE_TONE: Record<string, string> = { A: 'text-[var(--good)]', B: 'text-[var(--good)]', C: 'text-[var(--text-2)]', D: 'text-[var(--bad)]', F: 'text-[var(--bad)]' };
const SORTS = [
  { value: 'pts', label: 'Started pts' },
  { value: 'gap', label: 'Biggest gap' },
  { value: 'week', label: 'Week' },
] as const;
type SortKey = (typeof SORTS)[number]['value'];
const gapOf = (t: TradeResult) => (t.graded ? Math.max(...t.sides.map((s) => Math.abs(s.net))) : -1);

const short = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);

export default function Trades() {
  const { a } = useDash();
  const { d } = a;
  const trades = a.trades;
  const [sortKey, setSortKey] = useState<SortKey>('pts');
  const sorted = useMemo(() => {
    const by: Record<SortKey, (x: TradeResult, y: TradeResult) => number> = {
      pts: (x, y) => y.startedPoints - x.startedPoints,
      gap: (x, y) => gapOf(y) - gapOf(x) || y.startedPoints - x.startedPoints,
      week: (x, y) => x.txn.leg - y.txn.leg || x.txn.created - y.txn.created,
    };
    return [...trades].sort(by[sortKey]);
  }, [trades, sortKey]);
  if (!trades.length) return <Note>No completed trades in this league for the selected weeks.</Note>;
  const teams = [...a.tradeTeams].sort((x, y) => y.net - x.net);
  const gradedTrades = trades.filter((t) => t.graded);
  const lopsided = [...gradedTrades].sort((x, y) => gapOf(y) - gapOf(x))[0];
  const topSide = lopsided ? [...lopsided.sides].sort((x, y) => y.net - x.net)[0] : null;
  const estimated = gradedTrades.some((t) => t.basis === 'faab');
  const best = teams[0];
  const worst = teams[teams.length - 1];
  const names = d.teams.map((t) => t.name);

  return (
    <div className="space-y-4">
      <Grid cols={3}>
        <Stat label="Completed trades" value={trades.length} sub={`${trades.reduce((n, t) => n + t.sides.reduce((m, s) => m + s.received.length, 0), 0)} players moved · ${gradedTrades.length} graded`} />
        <Stat label="Best trader (net started points)" value={<Delta v={best.net} d={0} />} sub={tn(a, best.rosterId)} />
        <Stat label="Worst trader" value={<Delta v={worst.net} d={0} />} sub={tn(a, worst.rosterId)} />
      </Grid>
      <Note>
        Net = started points the players you received gave your team after the trade, minus started points the players you sent gave their new teams. It's hindsight, not intent: it measures what happened on the field and ignores bench depth. Correct starts and incorrect benches (after the trade) compare each week's lineup with that team's perfect lineup; ties go to the manager.
        {' '}<b className="text-[var(--text)]">FAAB</b> is converted to started points at this league's own rate on winning waiver bids{a.faabRate != null ? ` (${fmt(a.faabRate, 2)} pts per $)` : ''}, so those grades are estimates and carry a *.
        {' '}Trades that include <b className="text-[var(--text)]">draft picks</b>, or no players at all, aren't graded (shown as –) because the value of a pick isn't known; they're left out of the team totals below.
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

      <Card title="Team trade record" subtitle="Graded trades only.">
        <DataTable wrap initialSort={{ key: 'net', dir: 'desc' }} rows={a.tradeTeams} columns={[
          { key: 'team', header: 'Team', render: (r) => <TeamLabel d={d} id={r.rosterId} />, sort: (r) => tn(a, r.rosterId) },
          { key: 'n', header: 'Trades', render: (r) => r.trades, sort: (r) => r.trades, align: 'right' },
          { key: 'u', header: 'Not graded', title: 'Trades with draft picks or no players; excluded from the columns to the right', render: (r) => r.ungraded, sort: (r) => r.ungraded, align: 'right' },
          { key: 'wl', header: 'Won / lost', render: (r) => `${r.wins}-${r.losses}`, sort: (r) => r.wins - r.losses, align: 'right' },
          { key: 'gain', header: 'Pts gained', render: (r) => fmt(r.gain, 0), sort: (r) => r.gain, align: 'right' },
          { key: 'gave', header: 'Pts given up', render: (r) => fmt(r.gaveUp, 0), sort: (r) => r.gaveUp, align: 'right' },
          { key: 'net', header: 'Net', render: (r) => <Delta v={r.net} d={0} />, sort: (r) => r.net, align: 'right' },
        ]} />
      </Card>

      {lopsided && topSide && (
        <Note>
          Biggest lopsided trade: week {lopsided.txn.leg}, <b className="text-[var(--text)]">{tn(a, topSide.rosterId)}</b> came out {fmt(topSide.net, 0)} started points ahead{lopsided.basis === 'faab' ? ' (FAAB estimated)' : ''}.
        </Note>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">All trades</h2>
        <div className="flex items-center gap-2 text-xs text-[var(--text-2)]">
          Sort by
          <Segmented value={sortKey} onChange={setSortKey} options={SORTS.map((o) => ({ value: o.value, label: o.label }))} />
        </div>
      </div>
      {estimated && <div className="-mt-2 text-xs text-[var(--text-2)]">* Grade includes FAAB valued at an estimated rate.</div>}

      <div className="grid gap-4 xl:grid-cols-2">
        {sorted.map((t) => (
          <Card key={t.txn.id} title={`Week ${t.txn.leg}: ${t.sides.map((s) => tn(a, s.rosterId)).join(' ↔ ')}`}
            subtitle={`${fmt(t.startedPoints, 0)} started pts moved${t.reason ? ` · not graded: ${t.reason}` : t.basis === 'faab' ? ` · FAAB valued at ${fmt(t.faabRate ?? 0, 2)} pts per $` : ''}`}
            right={<div className="flex gap-2 text-sm">{t.sides.map((s) => (
              <span key={s.rosterId}
                title={t.graded ? `${tn(a, s.rosterId)} grade${t.basis === 'faab' ? ' (includes estimated FAAB value)' : ''}` : `${tn(a, s.rosterId)}: not graded. ${t.reason}`}
                className={`rounded border border-[var(--border)] px-2 py-0.5 font-semibold ${GRADE_TONE[s.grade] ?? 'text-[var(--text-2)]'}`}>{s.grade}{t.basis === 'faab' ? '*' : ''}</span>
            ))}</div>}>
            {t.sides.map((s) => (
              <div key={s.rosterId} className="mb-3 last:mb-0">
                <div className="mb-1 flex items-center justify-between text-xs text-[var(--text-2)]">
                  <span><b className="text-[var(--text)]">{tn(a, s.rosterId)}</b> received</span>
                  <span>{t.graded ? 'net' : 'players only'} <Delta v={t.graded ? s.net : s.playersNet} d={0} /></span>
                </div>
                {s.received.length ? (
                  <DataTable dense wrap initialSort={{ key: 'pts', dir: 'desc' }} rows={s.received} columns={[
                    { key: 'p', header: 'Player', render: (r) => <PlayerLabel d={d} id={r.playerId} /> },
                    { key: 'ppg', header: 'PPG before → after', title: 'Points per game for his old team before the trade, and for his new team after it', render: (r) => `${r.ppgBefore == null ? '–' : fmt(r.ppgBefore)} → ${r.ppgAfter == null ? '–' : fmt(r.ppgAfter)}`, sort: (r) => (r.ppgAfter ?? 0) - (r.ppgBefore ?? 0), align: 'right' },
                    { key: 's', header: 'Starts', title: 'Weeks started out of weeks on his new roster', render: (r) => `${r.starts}/${r.weeksAfter}`, sort: (r) => r.starts, align: 'right' },
                    { key: 'cs', header: 'Correct starts', title: 'Weeks he started for this team and was also in that week\'s perfect lineup', render: (r) => `${r.correctStarts}/${r.starts}`, sort: (r) => r.correctStarts, align: 'right' },
                    { key: 'ib', header: 'Incorrect benches', title: 'Weeks he sat on this team\'s bench although he was in that week\'s perfect lineup', render: (r) => r.incorrectBenches, sort: (r) => r.incorrectBenches, align: 'right' },
                    { key: 'pts', header: 'Started pts', render: (r) => fmt(r.startedPoints), sort: (r) => r.startedPoints, align: 'right' },
                  ]} />
                ) : <div className="text-xs text-[var(--text-2)]">No players</div>}
                <Extras side={s} basis={t.basis} />
              </div>
            ))}
          </Card>
        ))}
      </div>
    </div>
  );
}

/** FAAB and draft picks a side received or sent, with the FAAB's estimated worth in started points. */
function Extras({ side, basis }: { side: TradeSide; basis: TradeResult['basis'] }) {
  const lines: string[] = [];
  if (side.faabIn) lines.push(`+ $${side.faabIn} FAAB received`);
  if (side.faabOut) lines.push(`− $${side.faabOut} FAAB sent`);
  if (side.picksIn.length) lines.push(`+ picks: ${side.picksIn.join(', ')}`);
  if (side.picksOut.length) lines.push(`− picks sent: ${side.picksOut.join(', ')}`);
  if (!lines.length) return null;
  return (
    <div className="mt-1 text-xs text-[var(--text-2)]">
      {lines.join(' · ')}
      {basis === 'faab' && (side.faabIn || side.faabOut) ? <> · FAAB ≈ <Delta v={side.faabValue} d={0} /> pts (est.)</> : null}
    </div>
  );
}
