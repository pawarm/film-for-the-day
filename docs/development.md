# Development

[Back to the README](../README.md)

## Commands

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

Run `npm run test:pwa` to build the preview and check its manifest and offline reload at `/development/`. The smoke test uses the same Playwright Chromium install as the browser tests.

How to curate the collection with `suggest:collection`, `refresh:collection` and `build:collection` is in [The collection and its dates](collection.md#curating-the-collection).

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
