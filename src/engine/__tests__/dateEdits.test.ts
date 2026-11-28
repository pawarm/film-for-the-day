import { describe, expect, it } from 'vitest';
import {
  addUserDate,
  applyDateEdits,
  buildUserDate,
  datasetForExport,
  dateFingerprint,
  defaultIncludeYear,
  hideDate,
  showDate,
  visibleDates,
} from '../dateEdits';
import { collect, exactMatchIndex } from '../pick';
import type { DateEntry, DatesDataset, TitleRecord } from '../types';

function makeTitle(id: string, title: string, dates: DateEntry[]): TitleRecord {
  return { id, title, dates };
}

const usPremiere: DateEntry = {
  date: '11-27',
  year: 1976,
  kind: 'release_us',
  description: 'US nationwide premiere 27 November 1976',
  source: 'wikidata',
};

const story: DateEntry = {
  date: '12-24',
  year: 1945,
  kind: 'story',
  description: 'Christmas Eve in Bedford Falls.',
  source: 'wikipedia',
};

describe('date fingerprints and overlay', () => {
  it('fingerprints engine dates by fields and user dates by id', () => {
    expect(dateFingerprint(usPremiere)).toBe('release_us|11-27|1976||');
    expect(dateFingerprint({ ...usPremiere, description: 'other wording' })).toBe(
      'release_us|11-27|1976||'
    );
    expect(
      dateFingerprint({ ...story, id: 'abc', source: 'user' })
    ).toBe('user:abc');
  });

  it('hides an engine date so collect and the day-strip ignore it', () => {
    const titles = [makeTitle('tt1', 'Network', [usPremiere, story])];
    const edits = hideDate({}, 'tt1', usPremiere);
    const applied = applyDateEdits(titles, edits);
    expect(applied[0].dates.filter((d) => d.hidden).map((d) => d.kind)).toEqual(['release_us']);
    expect(visibleDates(applied[0].dates).map((d) => d.kind)).toEqual(['story']);

    const on = { year: 2026, month: 11, day: 27 };
    expect(collect(applied, on, 0).map((p) => p.title)).toEqual([]);
    expect(exactMatchIndex(applied)(on)).toBe(false);
    expect(collect(titles, on, 0).map((p) => p.title)).toEqual(['Network']);
  });

  it('show undoes hide', () => {
    const titles = [makeTitle('tt1', 'Network', [usPremiere])];
    const hidden = hideDate({}, 'tt1', usPremiere);
    const shown = showDate(hidden, 'tt1', usPremiere);
    expect(shown).toEqual({});
    expect(applyDateEdits(titles, shown)[0].dates[0].hidden).toBeUndefined();
  });

  it('adds a user date that scores like a curated story date', () => {
    const titles = [makeTitle('tt1', 'Network', [])];
    const item = buildUserDate({
      iso: '2026-01-03',
      kind: 'story',
      description: 'A made-up connection for the third of January.',
    });
    expect(item?.source).toBe('user');
    expect(item?.date).toBe('01-03');
    expect(item?.year).toBe(2026);
    const edits = addUserDate({}, 'tt1', item!);
    const applied = applyDateEdits(titles, edits);
    const [pick] = collect(applied, { year: 2026, month: 1, day: 3 }, 0);
    expect(pick.title).toBe('Network');
    expect(pick.reasons[0].kind).toBe('story');
    expect(pick.score).toBeCloseTo(58);
  });

  it('can hide a user-added date and export omits hidden while keeping added', () => {
    const item = buildUserDate({
      iso: '2026-01-03',
      kind: 'story',
      description: 'User note.',
    })!;
    const titles = [makeTitle('tt1', 'Network', [usPremiere])];
    let edits = addUserDate({}, 'tt1', item);
    edits = hideDate(edits, 'tt1', usPremiere);
    const dataset: DatesDataset = {
      meta: { list: 'sample', title_count: 1 },
      titles,
    };
    const exported = datasetForExport(dataset, edits);
    expect(exported.titles[0].dates.map((d) => d.kind)).toEqual(['story']);
    expect(exported.titles[0].dates[0].hidden).toBeUndefined();
    expect(exported.titles[0].dates[0].source).toBe('user');
  });

  it('omits the year when asked, and requires a person for births', () => {
    const noYear = buildUserDate({
      iso: '2026-10-31',
      kind: 'holiday',
      includeYear: false,
    });
    expect(noYear?.year).toBeNull();
    expect(noYear?.date).toBe('10-31');
    expect(
      buildUserDate({ iso: '2026-06-25', kind: 'birth' })
    ).toBeNull();
    const born = buildUserDate({
      iso: '1924-06-25',
      kind: 'birth',
      person: 'Sidney Lumet',
      role: 'director',
    });
    expect(born?.person).toBe('Sidney Lumet');
    expect(born?.role).toBe('director');
  });
});

describe('defaultIncludeYear', () => {
  it('leaves the year out while the date is still in the year on screen', () => {
    expect(defaultIncludeYear('2026-11-26', '2026-11-26')).toBe(false);
    expect(defaultIncludeYear('2026-02-09', '2026-11-26')).toBe(false);
  });

  it('counts the year once the user picks a different one', () => {
    expect(defaultIncludeYear('2018-02-09', '2026-11-26')).toBe(true);
  });

  it('does not count a year from an unfinished date', () => {
    expect(defaultIncludeYear('', '2026-11-26')).toBe(false);
    expect(defaultIncludeYear('2018-02-30', '2026-11-26')).toBe(false);
  });
});
