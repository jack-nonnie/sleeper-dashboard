import { sleeper } from '../api/sleeper';
import { traceOrigins, type PriorOrigins } from '../analytics/acquisition';
import { MAX_WEEK, normalizePicks, normalizeTransactions, type Source } from './loadSeason';
import type { SleeperTransaction } from '../api/types';

/**
 * Reads the draft and every completed move of each earlier season of a league (following previous_league_id)
 * and works out how each roster originally acquired each player. Only needed for dynasty leagues, where
 * players stay on a roster for years. Scores and matchups are not loaded, so this is cheaper than a full season.
 */
export async function loadPriorOrigins(
  leagueId: string, src: Source = sleeper, max = 11,
): Promise<PriorOrigins> {
  const seasons: { picks: ReturnType<typeof normalizePicks>; transactions: ReturnType<typeof normalizeTransactions> }[] = [];
  const first = await src.league(leagueId);
  let id = first?.previous_league_id && first.previous_league_id !== '0' ? first.previous_league_id : null;
  while (id && seasons.length < max) {
    const league: Awaited<ReturnType<Source['league']>> = await src.league(id);
    if (!league) break;
    const weeks = Array.from({ length: MAX_WEEK }, (_, i) => i + 1);
    const [draft, rawPicks, rawTxns] = await Promise.all([
      league.draft_id ? src.draft(league.draft_id) : Promise.resolve(null),
      league.draft_id ? src.draftPicks(league.draft_id) : Promise.resolve([]),
      Promise.all(weeks.map((w) => src.transactions(id as string, w))),
    ]);
    seasons.push({
      picks: normalizePicks(rawPicks ?? [], draft, []),
      transactions: normalizeTransactions(rawTxns.flatMap((t): SleeperTransaction[] => t ?? [])),
    });
    id = league.previous_league_id && league.previous_league_id !== '0' ? league.previous_league_id : null;
  }
  return traceOrigins(seasons.reverse()); // oldest first
}
