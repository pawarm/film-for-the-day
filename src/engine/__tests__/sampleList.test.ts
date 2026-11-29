import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { addDays, thanksgivingDate } from '../calendar';
import { nextFilmDate } from '../nextDate';
import { collect } from '../pick';
import type { DatesDataset } from '../types';
import { listCoverage } from '../../../scripts/sample-coverage';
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

  it('picks Cinderella for its premiere, not a voice actor birthday', () => {
    const cinderella = titles.find((t) => t.id === 'tt0042332');
    expect(cinderella).toBeTruthy();
    const next = nextFilmDate(cinderella!, { year: 2026, month: 11, day: 29 }, 'PL');
    expect(next?.item.kind).toBe('premiere');
    expect(next?.date).toEqual({ year: 2027, month: 2, day: 15 });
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
          (r) => r.delta === 0 && (r.kind === 'story' || r.kind === 'thematic' || r.kind === 'holiday')
        )
      )
    ).toBe(true);
  });

  it('puts Halloween films on 31 October 2026', () => {
    const picks = collect(titles, { year: 2026, month: 10, day: 31 });
    const names = picks.filter((p) => p.has_exact).map((p) => p.film.title);
    expect(names).toEqual(
      expect.arrayContaining(['The Batman', 'The Rocky Horror Picture Show', 'Frankenweenie'])
    );
  });

  it('has days with no film of its own, each with one a day away', () => {
    const quiet: string[] = [];
    for (let i = 0; i < 365; i++) {
      const day = addDays({ year: 2026, month: 1, day: 1 }, i);
      if (collect(titles, day, 0).length > 0) continue;
      quiet.push(`${day.month}-${day.day}`);
      // The card says "Nothing on this day" and names the closest film.
      expect(collect(titles, day).length).toBeGreaterThan(0);
    }
    expect(quiet.length).toBeGreaterThan(0);
  });

  it('has a strong reason on most days, and films for nearly every themed day', () => {
    // The measure suggest-sample.ts picks films by; see scripts/sample-coverage.ts.
    for (const region of ['PL', 'US', 'GB', 'WORLD'] as const) {
      const { strong, themed } = listCoverage(titles, 2027, region);
      expect(strong.size).toBeGreaterThanOrEqual(255);
      expect(themed.size).toBeGreaterThanOrEqual(18);
    }
  });

  it('matches the Letterboxd sample CSV', () => {
    const parsed = parseContent(letterboxdCsv);
    expect(parsed.kind).toBe('letterboxd_csv');
    expect(parsed.titles.map((t) => t.title)).toEqual(titles.map((t) => t.title));
  });
});
