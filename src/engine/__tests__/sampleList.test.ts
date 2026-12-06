import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { addDays, thanksgivingDate } from '../calendar';
import { compareNextFilmDates, nextFilmDate } from '../nextDate';
import { collect } from '../pick';
import type { DatesDataset } from '../types';
import { listCoverage } from '../../../scripts/sample-coverage';
import { SAMPLE } from '../../../scripts/sample-films';
import sampleDates from '../../../lists/sample/dates.json';
import letterboxdCsv from '../../../samples/letterboxd_sample.csv?raw';
import { loadBuiltinSampleList } from '../storage';

const dataset = sampleDates as unknown as DatesDataset;
const titles = dataset.titles;

describe('bundled sample list', () => {
  it('loads on demand, so the first JS chunk does not carry the JSON', async () => {
    const list = await loadBuiltinSampleList();
    expect(list.isBuiltin).toBe(true);
    expect(list.name).toBe('sample');
    expect(list.dataset?.meta.title_count).toBe(dataset.meta.title_count);
    expect(list.titles).toHaveLength(dataset.meta.title_count);
  });

  it('is large enough to feel like a list, with story and holiday dates', () => {
    expect(dataset.meta.title_count).toBeGreaterThanOrEqual(20);
    expect(titles).toHaveLength(dataset.meta.title_count);
    expect(dataset.meta.coverage?.with_story_or_event).toBeGreaterThan(0);
  });

  it('only curates films from 2023 or earlier and bundles the same titles', () => {
    expect(Math.max(...SAMPLE.map((film) => film.year))).toBe(2023);
    expect(titles.map(({ id, year }) => ({ id, year }))).toEqual(
      SAMPLE.map(({ id, year }) => ({ id, year }))
    );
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

  // A full year of the sample is more than Vitest's 5s default on GitHub's runners.
  it('has a film of its own on every day of the year', () => {
    let quiet = 0;
    for (let i = 0; i < 365; i++) {
      const day = addDays({ year: 2026, month: 1, day: 1 }, i);
      if (collect(titles, day, 0).length > 0) continue;
      quiet++;
    }
    expect(quiet).toBe(0);
  }, 15_000);

  it('has a strong reason on most days, and films for nearly every themed day', () => {
    // The measure suggest-sample.ts picks films by; see scripts/sample-coverage.ts.
    for (const region of ['PL', 'US', 'GB', 'WORLD'] as const) {
      const { strong, themed } = listCoverage(titles, 2027, region);
      expect(strong.size).toBeGreaterThanOrEqual(230);
      expect(themed.size).toBeGreaterThanOrEqual(18);
    }
  }, 30_000);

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
