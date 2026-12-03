import { describe, expect, it } from 'vitest';
import {
  applyDateEdits,
  datasetForExport,
  dateFingerprint,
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
    expect(collect(applied, on, 0).map((p) => p.film.title)).toEqual([]);
    expect(exactMatchIndex(applied)(on)).toBe(false);
    expect(collect(titles, on, 0).map((p) => p.film.title)).toEqual(['Network']);
  });

  it('show undoes hide', () => {
    const titles = [makeTitle('tt1', 'Network', [usPremiere])];
    const hidden = hideDate({}, 'tt1', usPremiere);
    const shown = showDate(hidden, 'tt1', usPremiere);
    expect(shown).toEqual({});
    expect(applyDateEdits(titles, shown)[0].dates[0].hidden).toBeUndefined();
  });

  it('still shows a date added by hand before, and can hide it', () => {
    const added: DateEntry = {
      id: 'abc',
      date: '01-03',
      year: 2026,
      kind: 'story',
      description: 'User note.',
      source: 'user',
    };
    const titles = [makeTitle('tt1', 'Network', [usPremiere])];
    const edits = hideDate({ tt1: { hidden: [], added: [added] } }, 'tt1', usPremiere);
    const applied = applyDateEdits(titles, edits);
    expect(collect(applied, { year: 2026, month: 1, day: 3 }, 0).map((p) => p.film.title)).toEqual([
      'Network',
    ]);
    const dataset: DatesDataset = { meta: { list: 'sample', title_count: 1 }, titles };
    const exported = datasetForExport(dataset, edits);
    expect(exported.titles[0].dates.map((d) => d.kind)).toEqual(['story']);
    expect(exported.titles[0].dates[0].hidden).toBeUndefined();
    expect(exported.titles[0].dates[0].source).toBe('user');
  });

  it('stores the display name on a backup and leaves the original dataset alone', () => {
    const titles = [makeTitle('tt1', 'Network', [usPremiere])];
    const dataset: DatesDataset = { meta: { list: 'two-films', title_count: 1 }, titles };
    const exported = datasetForExport(dataset, {}, '  Filmy   na zimę  ');
    expect(exported.meta.title).toBe('Filmy na zimę');
    expect(exported.meta.list).toBe('two-films');
    expect(dataset.meta).toEqual({ list: 'two-films', title_count: 1 });
  });

  it('leaves an existing backup title in place when no display name is passed', () => {
    const dataset: DatesDataset = {
      meta: { list: 'two-films', title: 'Filmy na zimę', title_count: 1 },
      titles: [],
    };
    expect(datasetForExport(dataset, {}).meta.title).toBe('Filmy na zimę');
    expect(datasetForExport(dataset, {}, '   ').meta.title).toBeUndefined();
  });
});
