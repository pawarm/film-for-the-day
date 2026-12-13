import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { parseIsoDateString, thanksgivingDate } from '../calendar';
import { compareNextFilmDates, nextFilmDate } from '../nextDate';
import { collect } from '../pick';
import type { DatesDataset } from '../types';
import { pickYear, reasonStrength } from '../../../scripts/collection-coverage';
import { isFeatureFilm, isReleasedAtLeastAYearAgo } from '../../../scripts/collection-rules';
import { collectionFilmsInRegion, HOME_REGION_OPTIONS } from '../region';
import { createSchedule, yearPicks } from '../schedule';
import { collectionScheduleFilms } from '../collectionSchedule';
import { COLLECTION } from '../../../scripts/collection-films';
import collectionDates from '../../../lists/collection/dates.json';
import letterboxdCsv from '../../../samples/letterboxd_sample.csv?raw';
import { COLLECTION_LIST_KEY, loadBuiltinCollection } from '../storage';

const dataset = collectionDates as unknown as DatesDataset;
const titles = dataset.titles;

describe('bundled collection', () => {
  it('loads the built film records without personal-list import data', async () => {
    const list = await loadBuiltinCollection();
    expect(list.isBuiltin).toBe(true);
    expect(list.name).toBe(COLLECTION_LIST_KEY);
    expect(list.dataset?.meta.list).toBe('collection');
    expect(list.dataset?.meta.title_count).toBe(dataset.meta.title_count);
    expect(list.dataset?.titles).toHaveLength(dataset.meta.title_count);
    expect(list.titles).toEqual([]);
  });

  it('is large enough to feel like a list, with story and holiday dates', () => {
    expect(dataset.meta.title_count).toBeGreaterThanOrEqual(20);
    expect(titles).toHaveLength(dataset.meta.title_count);
    expect(dataset.meta.coverage?.with_story_or_event).toBeGreaterThan(0);
  });

  it('bundles only eligible features from the curated collection', () => {
    const builtOn = parseIsoDateString(dataset.meta.built_at!);
    expect(titles.map(({ id, year }) => ({ id, year }))).toEqual(
      COLLECTION.map(({ id, year }) => ({ id, year }))
    );
    for (const [i, film] of titles.entries()) {
      expect(isFeatureFilm(film, COLLECTION[i].runtimeMinutes), film.title).toBe(true);
      expect(isReleasedAtLeastAYearAgo(film, builtOn), film.title).toBe(true);
      expect(film.collection_regions).toEqual(COLLECTION[i].polishOnly ? ['PL'] : undefined);
      expect(film.collection_rank).toBe(i + 1);
    }
  });

  it('limits Filmweb-only titles to Poland', () => {
    const filmwebOnly = titles.find((film) => film.id === 'tt3745620');
    expect(filmwebOnly?.collection_regions).toEqual(['PL']);
    expect(collectionFilmsInRegion(titles, 'PL')).toContain(filmwebOnly);
    for (const home of ['US', 'GB', 'WORLD'] as const) {
      expect(collectionFilmsInRegion(titles, home)).not.toContain(filmwebOnly);
    }
  });

  it('requires a feature runtime and a full year since release', () => {
    const film = {
      id: 'tt001',
      title: 'Release cutoff fixture',
      type: 'movie',
      year: 2025,
      dates: [{ kind: 'premiere', date: '12-07', year: 2025 }],
    };
    expect(isFeatureFilm(film, 40)).toBe(false);
    expect(isFeatureFilm(film, 41)).toBe(true);
    expect(isFeatureFilm({ ...film, genres: ['Concert film'] }, 90)).toBe(false);
    expect(isFeatureFilm({ ...film, genres: ['Documentary'] }, 90)).toBe(false);
    expect(isFeatureFilm({ ...film, type: 'tvSeries' }, 90)).toBe(false);
    expect(isReleasedAtLeastAYearAgo(film, parseIsoDateString('2026-12-06'))).toBe(false);
    expect(isReleasedAtLeastAYearAgo(film, parseIsoDateString('2026-12-07'))).toBe(true);
  });

  it('keeps Godzilla Minus One as an exact match for Godzilla Day', () => {
    const picks = collect(titles, { year: 2026, month: 11, day: 3 }, 0);
    const godzilla = picks.find((pick) => pick.film.title === 'Godzilla Minus One');
    expect(
      godzilla?.reasons.some(
        (reason) => reason.kind === 'thematic' && reason.description?.includes('Godzilla Day')
      )
    ).toBe(true);
  });

  it("names Cinderella's soonest kept date, not a supporting voice birthday", () => {
    const cinderella = titles.find((t) => t.id === 'tt0042332');
    expect(cinderella).toBeTruthy();
    const next = nextFilmDate(cinderella!, { year: 2026, month: 11, day: 29 }, 'PL');
    expect(next?.item.person).not.toBe('Luis van Rooten');
    expect(next?.item.person).toBe('Wilfred Jackson');
    expect(next?.date).toEqual({ year: 2027, month: 1, day: 24 });
  });

  it('leads with a 50th premiere on 27 November 2026', () => {
    const [lead] = collect(titles, { year: 2026, month: 11, day: 27 });
    expect(lead.film.id).toBe('tt0074958');
    expect(lead.film.title).toBe('Network');
    expect(lead.has_exact).toBe(true);
    expect(lead.reasons.some((r) => r.delta === 0 && r.age === 50 && r.isStrongRound)).toBe(true);
  });

  it('still shows Prisoners on Thanksgiving when home is Poland (curated story date)', () => {
    const thanks = thanksgivingDate(2026);
    const names = collect(titles, thanks, 0, 'PL')
      .filter((p) => p.has_exact)
      .map((p) => p.film.title);
    expect(names).toContain('Prisoners');
  });

  it('puts Christmas Eve films on 24 December 2026', () => {
    const picks = collect(titles, { year: 2026, month: 12, day: 24 });
    const names = picks.filter((p) => p.has_exact).map((p) => p.film.title);
    expect(names).toEqual(
      expect.arrayContaining(["It's a Wonderful Life", 'Elf', 'How the Grinch Stole Christmas'])
    );
    expect(
      picks.some((p) =>
        p.reasons.some(
          (r) =>
            r.delta === 0 && (r.kind === 'story' || r.kind === 'thematic' || r.kind === 'holiday')
        )
      )
    ).toBe(true);
    expect(['How the Grinch Stole Christmas', "It's a Wonderful Life", 'Elf']).toContain(
      picks[0].film.title
    );
  });

  it('sorts Next date by how soon, so Christmas Eve films come before a round premiere tomorrow', () => {
    const from = { year: 2026, month: 12, day: 24 };
    const ranked = titles
      .map((film) => ({ film, next: nextFilmDate(film, from, 'US') }))
      .filter((row) => row.next)
      .sort((a, b) => compareNextFilmDates(a.next, b.next));
    const grinch = ranked.findIndex((r) => r.film.title === 'How the Grinch Stole Christmas');
    const general = ranked.findIndex((r) => r.film.title === 'The General');
    expect(grinch).toBeGreaterThanOrEqual(0);
    expect(general).toBeGreaterThan(grinch);
    expect(ranked[0].next?.daysAway).toBe(0);
  });

  it('puts Halloween films on 31 October 2026', () => {
    const picks = collect(titles, { year: 2026, month: 10, day: 31 });
    const names = picks.filter((p) => p.has_exact).map((p) => p.film.title);
    expect(names).toEqual(
      expect.arrayContaining(['The Batman', 'The Rocky Horror Picture Show', 'Frankenweenie'])
    );
    expect(picks[0].film.title).toBe('The Batman');
    expect(picks.slice(0, 3).map((p) => p.film.title)).toEqual(
      expect.arrayContaining(['The Batman', 'The Rocky Horror Picture Show', 'Frankenweenie'])
    );
  });

  it('leads Star Wars Day with a Star Wars film', () => {
    const [lead] = collect(titles, { year: 2026, month: 5, day: 4 });
    expect(lead.film.title).toMatch(/Star Wars|Empire Strikes Back|Return of the Jedi/i);
    expect(
      lead.reasons.some((r) => r.delta === 0 && /Star Wars Day/i.test(r.description || ''))
    ).toBe(true);
  });

  it.each(HOME_REGION_OPTIONS.map(({ id }) => id))(
    'matches the 2026 baseline of one strong lead every day for %s',
    (home) => {
      const days = pickYear(collectionFilmsInRegion(titles, home), 2026, home);
      const uncovered = days.filter(({ pick }) => !pick || reasonStrength(pick) !== 'strong');
      expect(days).toHaveLength(365);
      expect(uncovered.map(({ date }) => date)).toEqual([]);
    },
    15_000
  );

  it.each(HOME_REGION_OPTIONS.map(({ id }) => id))(
    'schedules a different film every day in 2026 and 2027 for %s',
    (home) => {
      const getSchedule = createSchedule(collectionFilmsInRegion(titles, home), home);
      for (const year of [2026, 2027]) {
        const scheduled = [...getSchedule(year).values()].flatMap(({ pick }) =>
          pick ? [pick.film.id] : []
        );
        expect(scheduled).toHaveLength(365);
        expect(new Set(scheduled).size).toBe(365);
      }
    },
    15_000
  );

  it.each(HOME_REGION_OPTIONS.map(({ id }) => id))(
    'builds the same 2026–2029 schedules from known picks as the whole chain for %s',
    async (home) => {
      const films = collectionScheduleFilms(titles, home);
      const chain = createSchedule(films, home);
      const years = [2026, 2027, 2028, 2029];
      const picks = Object.fromEntries(years.map((year) => [year, yearPicks(chain(year), year)]));
      // What this build ships matches the chain.
      const shipped = (await loadBuiltinCollection()).schedulePicks?.[home] ?? {};
      expect(shipped[new Date().getFullYear()]).toBeDefined();
      for (const [year, ids] of Object.entries(shipped)) {
        if (picks[year]) expect(ids).toEqual(picks[year]);
      }
      // A page opened in a later year builds only that year, the same as the chain.
      for (const year of years.slice(1)) {
        expect(createSchedule(films, home, { [year - 1]: picks[year - 1] })(year)).toEqual(
          chain(year)
        );
      }
    },
    30_000
  );

  it('keeps the ranking-union Letterboxd CSV importable, with an IMDb id on every row', () => {
    const parsed = parseContent(letterboxdCsv);
    expect(parsed.kind).toBe('letterboxd_csv');
    expect(parsed.dropped).toEqual([]);
    expect(parsed.titles).toHaveLength(553);
    const ids = parsed.titles.map((t) => t.id);
    expect(ids.every((id) => typeof id === 'string' && /^tt\d+$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(553);
    expect(parsed.titles.every((t) => t.year && t.year >= 1900)).toBe(true);
  });
});
