# The collection and its dates

[Back to the README](../README.md)

Recommendations can come from premiere anniversaries, eligible birthdays and death anniversaries, confirmed story and historical dates, and themed days such as holidays and world days.

## Date sources

- **Premieres** — Wikidata (`P577`), split into world, US, UK and Poland, with corrections in `data/overrides/releases.json`. A national premiere counts only in its own country, except the US one, which counts everywhere (so a UK user never sees "premiered in Poland").
- **People** — birthdays and death anniversaries from Wikidata (`P569` / `P570`) can count for directors, the first three billed on-screen cast members, and the first-billed voice performer. The app also accepts dates added by hand. Dates known only to the month or year are ignored. Film details can show other credits, including writers and composers.
- **Story and historical dates** — from Wikidata (`P1080`, `P921`, `P2408`, `P585`) and from the curated file `data/overrides/story_dates.json`, which takes priority. A line can name `regions` the way a calendar day does, and then only those homes see it.
- **Themed days** — `data/calendar/themed_days.json`, 30 days such as Christmas, Halloween, Easter, Thanksgiving, Midsummer Eve, Groundhog Day, Pi Day, Star Wars Day, Bloomsday, Bastille Day, Back to the Future Day, Polish Independence Day and St. Andrew's Eve, plus every Friday the 13th. A film gets one when its titles, plot, genres or Wikidata subjects match the day's keywords. Some days count only for their country (Polish Independence Day for a Polish home, 4 July for a US one). The card says why the film fits, from the strongest tie it finds: the story is set then, the film is about or shows the day (Wikidata `P2408`, `P921`, `P180`), or the day's word is in its genre, title or plot. For example: "It's Christmas, and it's a Christmas film." Each day's `name` is what the card shows; its `note` is for whoever edits the file. A hand-written line in `story_dates.json` wins over these. Lists built before this show just the day's name until they're rebuilt.

Wikidata also supplies genres (`P136`, added to any from an IMDb CSV; they help match themed days), the latest IMDb rating it records (`P444`, used only when the CSV has none), and links to the film on TMDB, Filmweb and Wikipedia. Genres and ratings aren't shown; they only feed the matching and ranking.

## Yearly schedule

The app builds a deterministic schedule for each home setting, starting with 2026. It gives dates with fewer candidates first choice of the films. Each year avoids showing a film within seven calendar days of its date the previous year and avoids repeating a director within seven days. It prefers a different film every day. When the list runs out of fresh films, it can reuse the eligible film with the longest gap.

Exact dates come first. The schedule can use a reason up to three days away or show an undated film as a wildcard. A personal list has its own schedule. When collection fallback is enabled, a collection recommendation takes priority over an undated personal wildcard. Watched and hidden films are skipped in the day's order without rebuilding the yearly schedule.

The date engine ranks premieres, people and calendar occasions by their reasons and round anniversaries. Films tied strongly to another date get preference there when alternatives are available. Decade balance breaks ties among otherwise comparable films, then the collection's curated order. In your own list, IMDb rating takes the place of that order.

## Curating the collection

Edit `scripts/collection-films.ts` to curate the collection. Give each film the English title it is widely known by, and put its own title in `originalTitle` when that differs; search and themed days still use it. Run `npm run suggest:collection -- --year 2027` to find candidates that address weak daily picks and uncovered occasions across the four home settings. Review the suggestions, add eligible films, then run `refresh:collection`, `build:collection`, and `report:schedule`. Keep the file in its curated order: broadly, films that more of the rankings agree on first, and films added for a particular date last. The schedule uses that order to break ties. A confirmed story date can go in `data/overrides/story_dates.json`. The build checks release age, feature length (more than 40 minutes) and known ineligible genres. Curators also verify that each title is a film, including when a source has missing or inaccurate metadata; `ignoreGenres` leaves out a genre Wikidata states in error. [Academy feature-length definition](https://www.oscars.org/oscars/rules-eligibility)

`npm run report:schedule` defaults to 2027 so the report can compare with the first scheduled year, 2026. Pass another year with `npm run report:schedule -- 2028`. It runs offline and compares each home's yearly schedule with the previous scheduled year. The report groups picks by reason strength and counts nearby and wildcard picks separately. The variety counts are per showing, so a co-production counts once for each country.

The country snapshot in `data/collection-countries.json` matches IMDb title IDs (P345) to countries of origin (P495). Titles with no country in the snapshot count as unknown. [Wikidata country of origin](https://www.wikidata.org/wiki/Property:P495)

### Local ranking snapshots

The existing snapshots were dated 29 November 2026. They contain one JSON file per ranked film with its source, chart URL, rank, title, year and cross-referenced IDs. Their original capture method is undocumented. For a refresh, use an export or data you have permission to reuse, normalize one row per film and put it under `data/rankings/imdb`, `data/rankings/letterboxd`, `data/rankings/filmweb` or `data/rankings/tmdb`. The suggestion tool uses the first three sources and matches each row’s `source` and `imdb_id`. Verify the IMDb ID against the title and year before adding the row. All four charts are shown when a film has a matching service link and rank. [IMDb data-use terms](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX) · [Letterboxd terms](https://letterboxd.com/legal/terms-of-use/) · [Filmweb terms](https://www.filmweb.pl/regulations)

IMDb offers official datasets for qualifying personal, non-commercial use. Check permission for the intended use before obtaining fresh chart data from any of these services. Raw ranking inputs stay gitignored. Wikidata supplies additional candidates for weak dates. Use `polishOnly: true` when a film's sole ranking source is Filmweb.

#### Showing chart positions

Development and production use the same checked-in `data/film-charts.json`. It contains chart names, snapshot dates and ranks keyed by IMDb ID, including films outside the collection so imported lists work too. The app makes no chart requests. Chart positions do not affect the daily schedule.

To refresh, replace the raw snapshots with data cleared for publication. Keep one chart and one snapshot date per service directory. Each row needs a matching lowercase `source`, an `imdb_id`, a positive integer `rank`, the chart name in `list` and a `fetched_at` date in YYYY-MM-DD format. Run `npm run build:charts` and commit the regenerated file. The command requires all four charts.
