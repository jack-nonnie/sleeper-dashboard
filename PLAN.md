# Sleeper League Dashboard — Plan

## Context
The repo `jack-nonnie/sleeper-dashboard` is empty (no commits). The goal is a web dashboard where someone enters a Sleeper league ID (or username) and gets charts and stats about that league: records, where points come from, lineup decisions, draft, trades, and more. This first pass is brainstorming plus architecture. Nothing gets built until the plan is approved.

Note: this container can't reach `docs.sleeper.com` or `api.sleeper.app` (both are blocked by the network policy). The API summary below comes from my knowledge of the public Sleeper API. To test against real league data, `api.sleeper.app` and `api.sleeper.com` must be added to the environment's allowed hosts.

## What the Sleeper API gives us (read-only, no auth, CORS-enabled, keep under ~1000 calls/min)
| Endpoint | Key fields we use |
|---|---|
| `/v1/league/{id}` | `season`, `status`, `settings` (`playoff_week_start`, `leg`, `last_scored_leg`, `league_average_match`, `waiver_budget`, `trade_deadline`, `type` redraft/keeper/dynasty), `scoring_settings`, `roster_positions`, `previous_league_id`, `draft_id` |
| `/v1/league/{id}/users` | `user_id`, `display_name`, `avatar`, `metadata.team_name` |
| `/v1/league/{id}/rosters` | `roster_id`, `owner_id`, `co_owners`, `players`, `starters`, `reserve`, `taxi`, `settings` (`wins`, `losses`, `ties`, `fpts(+_decimal)`, `fpts_against`, `ppts` = max potential points, `waiver_budget_used`, `total_moves`), `metadata.record` |
| `/v1/league/{id}/matchups/{week}` | `roster_id`, `matchup_id`, `points`, `starters`, `starters_points`, `players`, `players_points` (**bench points included, in league scoring**) |
| `/v1/league/{id}/transactions/{leg}` | `type` (trade/waiver/free_agent/commissioner), `status` (complete/failed), `adds`, `drops`, `roster_ids`, `draft_picks`, `waiver_budget`, `settings.waiver_bid`, `leg`, `created`, `creator`, `consenter_ids` |
| `/v1/league/{id}/winners_bracket`, `/losers_bracket` | `r`, `m`, `t1`, `t2`, `w`, `l`, `p` (placement) |
| `/v1/league/{id}/traded_picks` | future pick ownership (`season`, `round`, `roster_id`, `owner_id`, `previous_owner_id`) |
| `/v1/draft/{id}`, `/v1/draft/{id}/picks` | `type` (snake/auction/linear), `slot_to_roster_id`; picks: `player_id`, `round`, `pick_no`, `draft_slot`, `roster_id`, `is_keeper`, `metadata` (name, position, team, `amount` for auction) |
| `/v1/players/nfl` | ~5 MB player dictionary (`full_name`, `position`, `fantasy_positions`, `team`, `age`, `years_exp`, `injury_status`). Fetch at most once a day and cache it in IndexedDB |
| `/v1/players/nfl/trending/{add\|drop}` | league-wide add/drop trends |
| `/v1/state/nfl` | current `season`, `week` |
| `/v1/user/{username}`, `/v1/user/{id}/leagues/nfl/{season}` | look up leagues by username |
| *Unofficial:* `api.sleeper.com/projections/nfl/{season}/{week}`, `/stats/nfl/{season}/{week}` | per-player projected and actual raw stats. **Not in the docs and may change.** Needed for projections and for unrostered players |

One season costs about 45 requests: league, users, rosters, 18 matchups, 18 transactions, draft, picks, brackets, and traded picks.

## Feature list
### Your ideas (all doable)
1. Records and standings (W-L-T, PF, PA, streaks)
2. **Points by acquisition source**: draft / keeper / waiver / free agent / trade, as a % of starter points per team
3. **Starts by acquisition source**: the same split, counted by starts
4. **Perfect-lineup record**: each team's optimal score vs its opponent's *actual* score (and a second view against the opponent's optimal)
5. **Expected wins (all-play)**: each week, the share of other teams you outscored
6. Average points by draft round, overall and per team
7. Draft steals and busts: points vs. the expected curve for that pick and position
8. Trade stats: points and starts each player gave their new team, net per side, a hindsight winner
9. Start/sit stats: bad starts (benched a same-slot player who scored more) and the points that cost, plus missed starts
10. Points by position per team
11. Projected vs actual (needs the unofficial projections endpoint)

### New ideas
**Luck and schedule**
- **Luck index** = actual wins − all-play expected wins. A "luck vs skill" scatter (x = all-play win%, y = actual win%)
- **Schedule-swap matrix**: an N×N grid of each team's record if it had played every other team's schedule
- Record vs. league median each week (even if the league doesn't use median scoring)
- Close-game record (decided by < 5 pts), blowouts, "highest score in a loss" and "lowest score in a win"
- Points against vs. league average: who faced the toughest opponents

**Manager skill**
- **Lineup efficiency %** = actual / optimal points per team per week, shown as a heatmap. Cross-check against `ppts`
- "Ghost starts": empty lineup slots (`"0"` in `starters`) and starters who scored 0 (bye or inactive)
- Projections: did the manager start the *higher-projected* player? Separates bad process from bad luck ("decision vs. outcome" grid)
- Bench points left on the table: season total and worst single week

**Waivers and FAAB**
- Waiver MVP: most starter points from a pickup. Points per FAAB dollar per team
- **Bidding wars**: failed bids show up in transactions, so we can show winning bid vs. runner-up, overpay margin, and the most contested players
- **Post-claim production** (user request): for every claim, show the player's weekly points on the new team, points started vs. benched, starts, and how long he stayed rostered
- **Losing-bidder counterfactual** (user request): for each failed bid on a contested player, estimate what he would have meant to the team that lost the bid. For every week the winner kept him:
  - Insert the player into the losing team's roster for that week. Also remove the player that team listed as the drop in the failed bid, if any (from the failed transaction's `drops`), and take back that player's points if he was started
  - **"Realistic" impact**: in the weeks the winner started him, he replaces the losing team's lowest-scoring eligible starter, if he outscored that starter
  - **"Ceiling" impact**: change in the losing team's optimal-lineup score
  - Report points gained, **matchups flipped** (a loss that would have been a win against that week's actual opponent score), and record change
  - Shown as a "Bid regret" table and a per-player panel comparing the winner's actual gain with each losing bidder's hypothetical gain
- **"The one that got away"**: players a team dropped who then scored big for someone else
- Roster churn: total moves, average days a player stays rostered, most-traveled player ("journeyman", rostered by the most teams)

**Trades**
- Trade network chord diagram (who trades with whom)
- Trade timeline with a hindsight grade per trade. Traded picks linked to the players later drafted with them (dynasty)
- Pre- vs. post-trade points per game for each player moved

**Draft**
- Draft heatmap: position picked by round for each team (shows each team's strategy)
- Draft grade per team: total value over the expected pick curve
- Retention: % of each team's draft class still rostered at the end. Auction leagues: $ per point

**Roster construction**
- **NFL-team exposure**: "22% of your points came from Chiefs players", QB-WR stack frequency and stack payoff
- Positional radar: each team's points by position vs. league average
- Roster age and experience profile (rookies vs. vets, useful for dynasty)
- **Nemesis players**: opposing players who scored the most against you

**Weekly story**
- Score heatmap (team × week, colored by weekly rank) and a rank bump chart over the season
- Consistency: score distribution per team (box/violin), standard deviation, boom/bust rate
- Weekly awards: top score, lowest score, biggest blowout, closest game, best bench, "manager of the week"
- Custom power rankings (blend of PF, all-play, last-3-weeks form)

**Alternate standings** (in the Luck tab): what the playoff picture would look like if seeded by PF, all-play, or optimal-lineup record

**Deferred, not in v1:** playoff odds Monte Carlo simulation

**History (follow the `previous_league_id` chain)**
- All-time standings, titles (from `winners_bracket` `p=1`), all-time head-to-head matrix, biggest rivalries
- Season-over-season trend per manager
- Playoff bracket visualization

## Decisions (confirmed with user)
- Static React SPA (Vite + React + TS + ECharts + Tailwind + TanStack Query)
- Use the unofficial projections/stats endpoint, with a clean fallback: projection sections hide themselves with a note if the endpoint fails
- Season picker plus an all-time History tab
- v1 extras: Luck & schedule, Waivers/FAAB (including the counterfactual above), Trades+, Roster/weekly fun. Playoff sim is deferred

## Build order
1. Scaffold the project, then the API client, types, and `loadSeason` normalization. Landing page takes a league ID or a username → league list
2. Core analytics: standings, all-play, optimal lineup, acquisition timeline (the rest depends on these)
3. Tabs: Overview → Luck → Lineups/Start-Sit → Roster Sources → Draft → Trades → Waivers → Players & Positions → Weekly → History
4. Projections integration, with fallback
5. Polish: loading progress, caching, mobile layout, deploy config (GitHub Pages workflow)

## Architecture
- **Static SPA**: Vite + React + TypeScript, TanStack Query (fetch and cache), ECharts (charts: heatmap, chord, radar, box plots), Tailwind. No backend because the Sleeper API is CORS-open. Deploys free to GitHub Pages or Vercel. The league ID goes in the URL (`?league=...`) so links can be shared.
- Folders:
  - `src/api/sleeper.ts`: typed fetchers plus a request throttle
  - `src/api/types.ts`: API response types
  - `src/data/loadSeason.ts`: fetches everything for one season in parallel and normalizes it into a `SeasonData` model
  - `src/analytics/*.ts`: **pure functions**, one per feature (`standings`, `allPlay`, `optimalLineup`, `acquisition`, `startSit`, `draft`, `trades`, `waivers` (incl. `waiverCounterfactual`), `luck`, `history`)
  - `src/components/charts/*`: reusable chart wrappers
  - `src/pages/*`: tabs (Overview, Luck, Lineups, Roster Sources, Draft, Trades, Waivers, Players and Positions, Weekly, Playoffs, History)
- Key algorithms:
  - **Optimal lineup**: max-weight bipartite matching (players → `roster_positions` slots, eligibility from `fantasy_positions`, flex rules for FLEX/SUPER_FLEX/REC_FLEX/WRRB_FLEX/IDP). The roster is small, so Hungarian matching or brute force is fine. Exclude BN, IR, and TAXI slots.
  - **Acquisition attribution**: build an ownership timeline from draft picks plus `complete` transactions sorted by (`leg`, `created`). For each starter in week w, the label is the latest event that put that player on that roster at or before w. Fallback label: "carried over" (dynasty/startup).
  - **Expected draft points**: a smoothed curve of points vs. `pick_no`, per position. Residual = steal (+) or bust (−). "Points" means points scored while on any league roster, unless we use the unofficial stats endpoint.
- Edge cases: median-scoring leagues (`league_average_match`), ties, co-owners, orphaned rosters, in-progress seasons (stop at `last_scored_leg`), playoff weeks kept separate from the regular season, auction drafts, and leagues with no draft.

## Verification
- Vitest unit tests for each analytics module against small hand-built fixtures: optimal lineup with tricky flex combos, acquisition timeline with trade → drop → re-add, all-play math, and the waiver counterfactual (failed bid with a drop, a flipped matchup).
- Once `api.sleeper.app` is allowed: load a real league, check that standings match `rosters.settings`, that our optimal totals match `ppts`, and that PF matches `fpts`.
- Run the dev server and screenshot every tab with Playwright.
