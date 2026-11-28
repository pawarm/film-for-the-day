import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { addDays, thanksgivingDate } from '../calendar';
import { collect } from '../pick';
import type { DatesDataset } from '../types';
import sampleDates from '../../../lists/sample/dates.json';
import letterboxdCsv from '../../../samples/letterboxd_sample.csv?raw';

const dataset = sampleDates as unknown as DatesDataset;
const titles = dataset.titles;

describe('bundled sample list', () => {
  it('is large enough to feel like a list, with story and holiday dates', () => {
    expect(dataset.meta.title_count).toBeGreaterThanOrEqual(20);
    expect(titles).toHaveLength(dataset.meta.title_count);
    expect(dataset.meta.coverage?.with_story_or_event).toBeGreaterThan(0);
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

  it('still has days with nothing to show', () => {
    const empty: string[] = [];
    for (let i = 0; i < 365; i++) {
      const day = addDays({ year: 2026, month: 1, day: 1 }, i);
      if (collect(titles, day).length === 0) empty.push(`${day.month}-${day.day}`);
    }
    expect(empty.length).toBeGreaterThan(0);
    // 18 March 2026 has nothing, not even a film from the day before or after.
    expect(collect(titles, { year: 2026, month: 3, day: 18 })).toEqual([]);
  });

  it('matches the Letterboxd sample CSV', () => {
    const parsed = parseContent(letterboxdCsv);
    expect(parsed.kind).toBe('letterboxd_csv');
    expect(parsed.titles.map((t) => t.title)).toEqual(titles.map((t) => t.title));
  });
});
