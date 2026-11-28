# Film for the Day

A client-side film recommendation engine based on calendar dates. It works with **any list of titles** (not only a single watchlist): premiere anniversaries, birthdays and deaths of the director, writer, composer, and lead cast, confirmed story and historical dates, and themed days (holidays, world days).

Runs **100% in the browser** as a static Single Page Application (Vite + React + TypeScript) designed for zero-cost hosting on **GitHub Pages**.

A clone of this repository includes a demo list (`sample`). Personal lists imported in the browser are stored locally in your browser's `IndexedDB` and are never uploaded anywhere.

## Quick start

```bash
npm install
npm run dev      # start local dev server
npm test         # run engine unit tests (Vitest)
npm run build    # build static bundle into dist/
```

## Deploying to GitHub Pages

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repository, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Every push to `main` (or manual workflow dispatch) runs `.github/workflows/deploy.yml`, which tests, builds, and publishes `dist/` to GitHub Pages.

## Importing & Building a List in the Browser

The app opens on a single title card: one film for the day and the reason in one sentence. Use the arrow keys, the arrows, or a swipe to change the day. Away from today, a strip of nearby days appears at the top; a dot marks days that have a film. Click the date to jump to any day.

A day shows at most three films and three facts per film. Click another film or fact to make it the main one. "Hide extras" leaves just the film and its main fact, for a clean screenshot; the choice is remembered.

To add a list, click the list name in the top-right corner, open **Lists**, and drop a file or paste text (home country and saved data are under **Settings**):

1. **IMDb CSV export** (`watchlist`, `list`, or `ratings` — columns include `Const`, `Title`, `Year`, `Title Type`, `Release Date`).
2. **Letterboxd CSV export** (`watchlist.csv` or `films.csv` — columns `Name`, `Year`). Missing IMDb `tt…` IDs are resolved automatically via Wikidata SPARQL.
3. **Plain text list of `tt…` IDs or IMDb URLs** (or use the built-in 1-click **IMDb Watchlist Extractor** console snippet to copy all `tt…` IDs from an open IMDb list tab).
4. **Pre-built `dates.json`** (instant import with zero network calls; you can export any built list as `dates.json` to back it up or load it on another device).

## Date Sources & Ranking

- **Premieres** — Wikidata (`P577`, split into world / US / UK / Poland).
- **People** — director, writer, composer, lead cast, cinematographer, editor, up to three producers, and the author of the book or play the film is based on (`P144` → `P50`), with birth and death dates from Wikidata (`P569` / `P570`). Someone with several roles is named once, in their main one. Suspicious “1 January” dates (a common Wikidata precision error) are ignored.
- **Story and historical dates** — from Wikidata (`P1080`, `P921`, `P2408`, `P585`) and from the curated file `data/overrides/story_dates.json`, which takes priority.
- **Themed-day calendar** — `data/calendar/themed_days.json` (Christmas, Halloween, Easter, Thanksgiving, Midsummer Eve, Pi Day, Star Wars Day, Polish Independence Day, St. Andrew's Eve, etc.).
- **Premiere overrides** — `data/overrides/releases.json`.

Wikidata also supplies genres (`P136`, added to any from an IMDb CSV; they help match themed days, e.g. a "Christmas film" on Christmas), the latest IMDb rating it records (`P444`, used only when the CSV has none, to break ties), and links to the film on TMDB, Filmweb (for a Polish home) and Wikipedia.

A national premiere counts only in its own country, except the US one, which counts everywhere (so a UK user never sees "premiered in Poland"). The home country is set under **Settings**.

Exact day matches rank first. Multiple dates on **the same calendar day** (e.g. a Polish and US premiere, or a curated holiday date and a calendar hit) count once using the strongest reason, while the day before and the day after ($\pm 1$ day) combine with decay. Round anniversaries (`5, 10, 25, 50, 75, 100`) receive bonus weight.

## Directory layout

```
src/engine/                # TypeScript core (pick, build, wikidata, adapters, themed, IndexedDB storage)
src/components/            # React UI components (TitleCard, DayStrip, ListView, ListsPanel, SettingsPanel, FilmDetailModal)
lists/sample/              # Demo list bundled with the app
data/overrides/            # Curated story dates and premiere corrections
data/calendar/             # Holiday and themed-day calendar
samples/                   # Sample Letterboxd CSV for testing imports
```
