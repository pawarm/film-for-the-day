# Film for the Day

A film recommendation engine based on dates. It works with **any list of titles** (not only a single watchlist): premiere anniversaries, birthdays and deaths of the director, writer, composer, and lead cast, confirmed story and historical dates, and themed days (holidays, world days).

No extra libraries: the system Python 3 is enough. A TMDB key is optional.

A clone of this repository includes a small demo list (`sample`). Personal lists such as `lists/watchlist/` stay on your machine and are not published.

## Quick start

From the project directory:

```bash
python3 fftd.py pick --list sample
python3 fftd.py pick 2026-11-26 --list sample
python3 fftd.py pick 2026-11-26 --list sample --top 10
python3 fftd.py pick 2026-11-26 --list sample --json
```

`python3 pick.py 2026-11-26 --list sample` reads the same set as `python3 fftd.py pick --list sample` (`lists/sample/dates.json`).

Without `--list`, the default name is `watchlist`. Import your own list locally under that name (it is gitignored).

## Importing a list

```bash
python3 fftd.py import FILE --list NAME
python3 fftd.py import FILE --list NAME --force   # save even an empty list
```

Three formats are recognized. Several lists can sit side by side in `lists/<name>/`. A file with no titles **does not overwrite** an existing list unless you pass `--force`.

### IMDb CSV export (watchlist, list, or ratings)

1. Sign in at [imdb.com](https://www.imdb.com).
2. Open your watchlist, a list, or your ratings.
3. Click the `…` menu (three dots) and choose **Export** / **Export this list**.
4. Save the CSV file (columns include `Const`, `Title`, `Year`, `Title Type`, `Release Date`).

```bash
python3 fftd.py import ~/Downloads/WATCHLIST.csv --list mine
python3 fftd.py build --list mine
python3 fftd.py pick --list mine
```

### Letterboxd CSV export

Letterboxd **does not include IMDb ids** (`tt…`). The program matches title and year through Wikidata; if you set the `TMDB_API_KEY` environment variable, it also tries TMDB when there is no hit.

1. Go to [letterboxd.com](https://letterboxd.com) and sign in.
2. Settings → **Import & Export** → **Export your data**.
3. From the unpacked archive, use `watchlist.csv` or `films.csv` (columns `Name`, `Year`).

```bash
python3 fftd.py import ~/Downloads/letterboxd-watchlist.csv --list letterboxd
python3 fftd.py build --list letterboxd
python3 fftd.py pick --list letterboxd
```

A sample file (5 titles) is in `samples/letterboxd_sample.csv`.

### Plain text file

One line = one `tt…` id or a URL `https://www.imdb.com/title/tt…/`. Lines starting with `#` are skipped.

```bash
python3 fftd.py import ttids.txt --list watchlist
```

(`ttids.txt` is any file of yours — it is not in the repository.)

## Building the date set

```bash
python3 fftd.py build --list NAME
python3 fftd.py build --list NAME --force   # fetch film data from Wikidata again
```

The default list is `watchlist`. The shared cache (`data/cache/`) is shared across lists and is local (not in git): a new list only downloads titles and people that are missing. Wikidata queries are rate-limited (a pause between batches).

Date sources:

- **Premieres** — Wikidata (P577, split into world / US / Poland). Optional fill-in from TMDB (`release_dates`: festival / premiere / theatrical / digital) when `TMDB_API_KEY` is set. Everything works without a key.
- **People** — director, writer, composer, lead cast (order from Wikidata, TMDB when needed) with birth and death dates. Suspicious “1 January” dates (a common Wikidata precision error) are dropped.
- **Story and historical dates** — from Wikidata (including narrative universe P1080, main subject P921, set in period P2408, events with a point in time P585) and from the hand-written file `data/overrides/story_dates.json`, which **takes priority**. No paid APIs are called.
- **Themed-day calendar** — `data/calendar/themed_days.json` (including Christmas, Halloween, Pi Day, 11 November, St. Andrew's Eve on 29/30 November, All Saints' Day). Matching uses keywords, the title, and Wikidata subjects; genre alone is not enough.
- Hand corrections of premieres: `data/overrides/releases.json`.

The list result lands in `lists/<name>/dates.json`.

## Ranking

Exact day matches come first. Several dates on **the same day** (for example a Polish and a US premiere, or a hand-written holiday date and a calendar hit) count as one hit — the strongest reason wins. Then stronger weights for “round” anniversaries (5, 10, 25, 50, 75, 100…); the anniversary is counted from the day that actually matched (including across New Year). Director ranks above cast (writer and composer in between), and near misses of ±2 days decay the score. Details are in `pick.py`.

## Live refresh from IMDb

```bash
python3 fftd.py refresh
python3 fftd.py refresh 'https://www.imdb.com/user/urXXXXXXXX/watchlist/'
python3 fftd.py refresh 'https://www.imdb.com/list/lsXXXXXXXX/'
```

With no URL, the command uses `lists/watchlist/source.json` if you have imported or refreshed a list locally. It then fetches the current list (HTML, CSV export, public GraphQL), writes `lists/watchlist/titles.json`, and rebuilds the date set on the same path as `fftd.py build`. New titles go into the shared cache; removed ones disappear from the list. If IMDb answers with an AWS WAF challenge (HTTP 202) or CloudFront 403, **nothing is saved** — a known limitation; no browser is launched. Update the list then via a CSV export and `fftd.py import`.

## Directory layout

```
lists/sample/              # demo list shipped in the repo
lists/<name>/titles.json   # imported list (personal names are gitignored)
lists/<name>/dates.json    # built date set
lists/<name>/source.json   # where the import came from
data/cache/                # local cache of films, people, and title matches
data/overrides/            # hand-written story dates and premiere corrections
data/calendar/             # holiday and themed-day calendar
```

`TMDB_API_KEY` is entirely optional. The program publishes nothing.
