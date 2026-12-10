# Film for the Day

A client-side film recommendation engine based on calendar dates. It works with **any list of titles** (not only a single watchlist): premiere anniversaries, birthdays and deaths of the director, writer, composer, and lead cast, confirmed story and historical dates, and themed days (holidays, world days).

Runs **100% in the browser** as a static Single Page Application (Vite + React + TypeScript) designed for zero-cost hosting on **GitHub Pages**.

The app starts with the Film for the Day collection. It includes feature films released at least a year ago, chosen from IMDb, Letterboxd, and Filmweb rankings and for their fit with particular dates. Films sourced only from Filmweb appear for Polish homes. Your own list takes priority. On days without a match from it, the collection supplies a recommendation. Turn off **Include the Film for the Day collection** under **Your list → Recommendations** to get recommendations only from your list. Your list stays in your browser's IndexedDB.

## Quick start

```bash
npm install
npm run dev      # start local dev server
npm run typecheck  # check app, scripts, and test tooling
npm run lint       # lint TypeScript and React Hooks
npm run knip       # find unused files, exports, and dependencies
npm run format     # format source and configuration with Prettier
npm run format:check # check formatting without writing files
npm test         # run engine unit tests (Vitest)
npm run build    # build static bundle into dist/
npm run report:schedule # measure the collection's daily picks in each home region

npm run suggest:collection   # propose films that would address weak days and uncovered occasions across homes
npm run refresh:collection   # fetch the collection's films and people from Wikidata into data/cache/, again for films an older version fetched (-- --force to refetch all)
npm run build:collection     # rebuild lists/collection/ from data/cache/ and the curated overrides
```

Run `npx playwright install chromium` after a fresh install or a Playwright upgrade. Then run `npm run test:e2e` for the browser tests or `npm run test:e2e:ui` for the interactive runner. If Linux also needs system dependencies, run `npx playwright install --with-deps chromium`.

Edit `scripts/collection-films.ts` to curate the collection. Give each film the English title it is widely known by, and put its own title in `originalTitle` when that differs; search and themed days still use it. Run `npm run suggest:collection -- --year 2027` to find candidates that address weak daily picks and uncovered occasions across the four home settings. Review the suggestions, add eligible films, then run `refresh:collection`, `build:collection`, and `report:schedule`. Keep the file in its curated order: broadly, films that more of the rankings agree on first, and films added for a particular date last. The schedule uses that order to break ties. A confirmed story date can go in `data/overrides/story_dates.json`. The build checks release age, feature length (more than 40 minutes) and known ineligible genres. Curators also verify that each title is a film, including when a source has missing or inaccurate metadata; `ignoreGenres` leaves out a genre Wikidata states in error. [Academy feature-length definition](https://www.oscars.org/oscars/rules-eligibility)

### Local ranking snapshots

The existing snapshots were dated 29 November 2026. They contain one JSON file per ranked film with its source, chart URL, rank, title, year and cross-referenced IDs. Their original capture method is undocumented. For a refresh, use an export or data you have permission to reuse, normalize one row per film and put it under `data/rankings/imdb`, `data/rankings/letterboxd`, or `data/rankings/filmweb`. The suggestion tool matches the row's `source` and `imdb_id`. Verify the IMDb ID against the title and year before adding the row. The site does not publish the source rankings, and the suggestion tool reads them from disk. [IMDb data-use terms](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX) · [Letterboxd terms](https://letterboxd.com/legal/terms-of-use/) · [Filmweb terms](https://www.filmweb.pl/regulations)

IMDb offers official datasets for qualifying personal, non-commercial use. Check permission for the intended use before obtaining fresh chart data from any of the three services. Raw ranking inputs stay gitignored. Wikidata supplies additional candidates for weak dates. Use `polishOnly: true` when a film's sole ranking source is Filmweb.

`npm run report:schedule` defaults to 2027 so the report can compare with the first scheduled year, 2026. Pass another year with `npm run report:schedule -- 2028`. It runs offline and compares each home's yearly schedule with the previous scheduled year. A strong reason is an exact premiere, story or calendar occasion, or a date tied to a director, lead actor, writer or composer. The variety counts are per showing, so a co-production counts once for each country.

The country snapshot in `data/collection-countries.json` matches IMDb title IDs (P345) to countries of origin (P495). Titles with no country in the snapshot count as unknown. [Wikidata country of origin](https://www.wikidata.org/wiki/Property:P495)

## Deploying to GitHub Pages

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repository, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Keep `main` authorized to deploy to the `github-pages` environment. Include the preview build script on `development` to enable that branch's preview.

Production is at [Film for the Day](https://pawarm.github.io/film-for-the-day/). Push to `development` and wait for CI and the Pages deployment, then open [Film for the Day Dev](https://pawarm.github.io/film-for-the-day/development/). Use your browser's install or Add to Home Screen command from that address to install the second app. The development app stores its own film list and preferences.

One Pages workflow publishes both versions together. It runs on pushes to `main`, after successful CI for pushes to `development`, and on manual runs from `main`. It builds production from `main` and the preview from the latest successful development push.

Run `npm run test:pwa` to build the preview and check its manifest and offline reload at `/development/`. The smoke test uses the same Playwright Chromium install as the browser tests.

## Using the app

The app suggests a home country from your browser language and time zone. You can change it in **Settings**. Until you choose one, the sealed ticket on your first day says what the app does and names the suggested country, with a **Change** link to Settings. Open **Library → Add yours** to use your own film list.

On the first visit each local day, **Read the clue** shows why the film was picked, with its year and director, but not its title. A reason that would name the film is replaced by a general one. Select **Reveal the film** to open it, or use **Just show me** from the sealed ticket. The browser keeps the revealed film for the rest of the local day. Later visits, archive dates and links to specific films open the full card directly. Each card shows one film and its reason. Use the arrow keys, the arrows, or a swipe to change the day. Away from today, a strip of nearby days appears at the top. A dot marks days that have a film. Click the date to jump to today or browse up to a year back, starting no earlier than January 1, 2026.

The card shows one film, up to three reasons for the pick, and a short premise when available. **Watched** records the film in **Library → Watched**. On today’s card it also closes the day, and Undo reopens it. **Hide** saves the film in **Library → Hidden** and shows another pick if one is available. You can unhide a film from that list. Watched and hidden films are excluded from later recommendations in this browser.

The card shows service links and a sharing action, with Copy film link on browsers without native sharing. When a personal list has no match and fallback is off, the card can take you to an earlier pick without revealing its title.

Sort the films by list order or A–Z. Searches show a result count and matching credits. Film rows keep recommendation dates private. Select the film title on a revealed card to open the same credits and links. The films list opens a film's credits and links to IMDb, Letterboxd, TMDB, Filmweb (for a Polish home) and Wikipedia.

**Copy film link** shares a revealed film and its original date, even after that date leaves the archive. **Copy ticket link** shares a sealed ticket that can be opened while the date is in the archive.

**Settings** holds your home country and appearance choices. **Reset title reveal** seals today’s ticket again while keeping your watch history. The countdown to the next ticket sits between the day arrows.

## Your list

A browser holds one list. Open **Library** and choose **Add yours**. If you already have a list, open **Your list → Replace list…**. You can drop a file or paste text in any of these formats.

1. **IMDb CSV export** (`watchlist`, `list`, or `ratings` — columns include `Const`, `Title`, `Year`, `Title Type`, `Release Date`).
2. **Letterboxd CSV export** (`watchlist.csv` or `films.csv` — columns `Name`, `Year`). Missing IMDb `tt…` IDs are resolved automatically via Wikidata SPARQL.
3. **Plain text list of `tt…` IDs or IMDb URLs**.
4. **A Film for the Day backup** (instant restore with zero network calls). Download one file with your personal list, watched films, and watched days from **Your list**. If you use the built-in collection, download your viewing history from **Watched**. Restoring adds viewing history and keeps newer screenings for films already marked. Older `dates.json` backups still restore the list.

Building a new list replaces the one you have. TV series are left out, and anything that couldn't be read or matched is named after the build. **Rebuild** fetches every fact again from Wikidata; **Remove** deletes it from the browser and brings the collection back.

The collection's premises are in `data/overrides/film_premises.json`, keyed by IMDb ID. A personal CSV can include a `Plot` or `Synopsis` column for films outside the collection.

## Date sources

- **Premieres** — Wikidata (`P577`), split into world, US, UK and Poland, with corrections in `data/overrides/releases.json`. A national premiere counts only in its own country, except the US one, which counts everywhere (so a UK user never sees "premiered in Poland").
- **People** — director, writer, composer, up to five lead cast, cinematographer, editor, up to three producers, and the author of the book or play the film is based on (`P144` → `P50`), with birth and death dates from Wikidata (`P569` / `P570`). Someone with several roles is named once, in their main one. Dates Wikidata knows only to the month or year (often stored as 1 January) are ignored.
- **Story and historical dates** — from Wikidata (`P1080`, `P921`, `P2408`, `P585`) and from the curated file `data/overrides/story_dates.json`, which takes priority. A line can name `regions` the way a calendar day does, and then only those homes see it.
- **Themed days** — `data/calendar/themed_days.json`, 30 days such as Christmas, Halloween, Easter, Thanksgiving, Midsummer Eve, Groundhog Day, Pi Day, Star Wars Day, Bloomsday, Bastille Day, Back to the Future Day, Polish Independence Day and St. Andrew's Eve, plus every Friday the 13th. A film gets one when its titles, plot, genres or Wikidata subjects match the day's keywords. Some days count only for their country (Polish Independence Day for a Polish home, 4 July for a US one). The card says why the film fits, from the strongest tie it finds: the story is set then, the film is about or shows the day (Wikidata `P2408`, `P921`, `P180`), or the day's word is in its genre, title or plot. For example: "It's Christmas, and it's a Christmas film." Each day's `name` is what the card shows; its `note` is for whoever edits the file. A hand-written line in `story_dates.json` wins over these. Lists built before this show just the day's name until they're rebuilt.

Wikidata also supplies genres (`P136`, added to any from an IMDb CSV; they help match themed days), the latest IMDb rating it records (`P444`, used only when the CSV has none), and links to the film on TMDB, Filmweb and Wikipedia. Genres and ratings aren't shown; they only feed the matching and ranking.

## Yearly schedule

The app builds a deterministic schedule for each home setting, starting with 2026. It gives dates with fewer candidates first choice of the films. Each year avoids showing a film within seven calendar days of its date the previous year and avoids repeating a director within seven days. It prefers a different film every day. When the list runs out of fresh films, it can reuse the eligible film with the longest gap.

Exact dates come first. The schedule can use a reason up to three days away or show an undated film as a wildcard. A personal list has its own schedule. When collection fallback is enabled, a collection recommendation takes priority over an undated personal wildcard. Watched and hidden films are skipped in the day's order without rebuilding the yearly schedule.

The date engine ranks premieres, people and calendar occasions by their reasons and round anniversaries. Films tied strongly to another date get preference there when alternatives are available. Decade balance breaks ties among otherwise comparable films, then the collection's curated order. In your own list, IMDb rating takes the place of that order.

## Directory layout

```
src/engine/                # TypeScript core (pick, build, wikidata, adapters, themed, IndexedDB storage)
src/components/            # React UI components (TitleCard, DayStrip, ListView, ListsPanel, Preferences, FilmDetailModal)
lists/collection/              # Collection bundled with the app
data/overrides/            # Curated story dates and premiere corrections
data/calendar/             # Holiday and themed-day calendar
data/cache/                # Wikidata facts for the collection and suggest:collection's candidates (not committed)
scripts/                   # suggest:collection, refresh:collection, build:collection and the curated film list
samples/                   # Sample Letterboxd CSV for testing imports
```
