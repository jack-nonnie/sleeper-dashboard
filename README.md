# Sleeper League Dashboard

Enter a [Sleeper](https://sleeper.com) league ID (or username) and get charts and tables about the league: luck, lineup mistakes,
where points really came from, draft steals, trades, waivers and more. It's a static site that talks straight to Sleeper's public API,
so there is no backend and nothing to host except the files.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # analytics unit + integration tests
npm run build      # static site in dist/
```

Open `?demo=1` (or click "Try the demo league") to explore a generated 3-season league without any network access.
Share links look like `?league=<id>&tab=luck&scope=all`.

## What's in it

| Tab | Highlights |
|---|---|
| Overview | Standings with record, PF/PA, expected wins, luck, perfect-lineup points, efficiency, power rank |
| Luck & schedule | Luck vs skill, expected wins, schedule-swap grid, schedule luck, close games, record vs median, alternate standings |
| Lineups | Record if everyone started their perfect roster, efficiency heatmap, bad starts and the points they cost, benched-but-should-have-started lists |
| Roster sources | % of points and starts from draft / waiver / free agent / trade (and keeper). In dynasty leagues players already on a roster are traced back through earlier seasons to the initial draft, a rookie draft, waiver, free agent or trade ("Carried over" if no add is found), top contributors per source and team, with each player's wrong starts / wrongly benched weeks vs. the perfect lineup |
| Draft | Points by round, started points and starts by round (drafting team only), steals and busts, picks passed by (or beating) the three players drafted next to them at their position, draft grade, retention, draft board by round and draft slot (auction: points per dollar) |
| Trades | Points and starts each traded player gave his new team, PPG before vs after, correct starts and incorrect benches vs. the perfect lineup, hindsight grade (FAAB valued at the league's own started points per $, marked as an estimate; trades with draft picks aren't graded), trades sortable by started points, who trades with whom |
| Waivers & FAAB | Best pickups (with correct starts / incorrect benches vs. the perfect lineup; points per FAAB dollar, N/A for $0 and free-agent pickups), FAAB efficiency per team (with the same start-decision totals), bidding wars, **bid regret** (what a losing bidder would have gotten had the claim gone to them), players dropped who thrived elsewhere |
| Positions & players | Points by position, position radar, **flex slots** (which position each team starts, a week-by-week "flex diary", flex points left on the bench), NFL-team exposure, QB stacks, nemesis players, projected vs actual |
| Weekly | Power rankings, consistency box plots, weekly score heatmap, standings race, weekly awards |
| History | Follows `previous_league_id`: all-time standings, champions, finish by year, head-to-head grid, playoff brackets |

Use the season picker (top right) to switch seasons and the toggle to include playoff weeks.

## How the trickier numbers work

- **Expected wins (all-play)**: each week, the share of the other teams you outscored; summed over the season. Luck = actual wins - expected wins.
- **Perfect lineup**: max-weight matching of players to your starting slots (QB/RB/WR/TE/FLEX/SUPER_FLEX/REC_FLEX/K/DEF/IDP...), computed per team per week with the Hungarian algorithm.
- **Roster source**: for each started player, the latest *completed* add to that roster (draft pick, waiver, free agent, trade) at or before that week. Failed claims never count.
- **Draft steals/busts**: a pick's season points vs. the average of players drafted nearby at the same position.
- **Bid regret**: for each failed waiver claim, the player is added to the losing team for each week the winner held him. *Realistic* only counts weeks the winner started him and slots him into the loser's real lineup (minus the player they would have dropped); *Perfect lineup* compares the loser's best possible lineup with and without him.

## Data sources and caveats

- Official API (`api.sleeper.app/v1`): leagues, rosters, matchups (with bench points), transactions, drafts, players. The ~5 MB player list is cached in IndexedDB for 24 h.
- **Unofficial** `api.sleeper.com` stats/projections endpoints power projected-vs-actual and fill in full-season points for unrostered players. They are undocumented and may change; the dashboard hides those sections when they fail.
- Player positions and NFL teams come from the current player list, not as of the week played.
- Sleeper only exposes historical rosters through each week's matchup `players` list, so players on IR in a past week can't be distinguished from bench players.

## Analytics (optional)

Visit counting is off unless the build has `VITE_GOATCOUNTER_CODE` set to a [GoatCounter](https://www.goatcounter.com) site code. When on, each league opened sends one anonymous hit with the page `/league/<id>` (demo leagues send `/demo`, and the home page `/`). There are no cookies and no API key; the GoatCounter dashboard's Pages table shows visitors per league ID. Ad blockers block it, so treat the numbers as a floor. Local development, tests and builds without the variable never send anything.

To turn it on for a Cloudflare deployment, add `VITE_GOATCOUNTER_CODE` under the project's **Settings → Build → Variables and secrets** (the build list, not the runtime Variables and Secrets list; Vite reads it at build time) and redeploy. To check it, open the site with DevTools → Network and look for a request to `<code>.goatcounter.com/count`.

## Deploying

`.github/workflows/deploy.yml` builds and publishes `dist/` to GitHub Pages on pushes to `main` (enable Pages with the "GitHub Actions" source in the repo settings).
