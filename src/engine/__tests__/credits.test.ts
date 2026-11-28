import { describe, expect, it } from 'vitest';
import { buildOneRecord } from '../build';
import { creditByline, mergePeople } from '../credits';
import type { ImportedTitle, PersonCacheRecord } from '../types';
import { emptyFilmRecord } from '../wikidata';

describe('mergePeople', () => {
  it('treats a bare name and an identified credit as one person, and keeps the ids', () => {
    const merged = mergePeople([
      [{ name: 'Kevin Costner' }],
      [{ qid: 'Q11930', nconst: 'nm0000126', name: 'Kevin Costner' }],
    ]);
    expect(merged).toEqual([
      { name: 'Kevin Costner', qid: 'Q11930', nconst: 'nm0000126' },
    ]);
  });

  it('keeps two identified people who happen to share a name', () => {
    const merged = mergePeople([
      [
        { nconst: 'nm1', name: 'John Smith' },
        { nconst: 'nm2', name: 'John Smith' },
      ],
    ]);
    expect(merged.map((p) => p.nconst)).toEqual(['nm1', 'nm2']);
  });

  it('does not let a repeated name use up the limit', () => {
    expect(mergePeople([[{ name: 'A' }, { name: 'A' }, { name: 'B' }]], 2).map((p) => p.name)).toEqual([
      'A',
      'B',
    ]);
  });
});

describe('creditByline', () => {
  it('names a director once', () => {
    expect(creditByline(['Kevin Costner', 'Kevin Costner'], ['Michael Blake'])).toBe('Kevin Costner');
  });

  it('says when the same people wrote and directed', () => {
    expect(creditByline(['Paul Thomas Anderson'], ['Paul Thomas Anderson'])).toBe(
      'Written and directed by Paul Thomas Anderson'
    );
    expect(creditByline(['Joel Coen', 'Ethan Coen'], ['Ethan Coen', 'Joel Coen'])).toBe(
      'Written and directed by Joel Coen and Ethan Coen'
    );
  });

  it('keeps the director names when someone else wrote, or more than two people did both', () => {
    expect(creditByline(['Kevin Costner'], ['Kevin Costner', 'Michael Blake'])).toBe('Kevin Costner');
    expect(creditByline(['A', 'B'], ['A'])).toBe('A, B');
    expect(creditByline(['A', 'B', 'C'], ['C', 'B', 'A'])).toBe('A, B');
  });

  it('is empty without a director', () => {
    expect(creditByline([], ['Michael Blake'])).toBeNull();
    expect(creditByline(null, null)).toBeNull();
  });
});

describe('a film built from a list and from Wikidata', () => {
  it('credits the director once and still keeps their birthday', () => {
    const title: ImportedTitle & { id: string } = {
      id: 'tt0099348',
      title: 'Dances with Wolves',
      year: 1990,
      directors: [{ name: 'Kevin Costner' }],
    };
    const film = {
      ...emptyFilmRecord('tt0099348'),
      directors: [{ qid: 'Q11930', nconst: 'nm0000126', name: 'Kevin Costner' }],
      writers: [{ qid: 'Q942773', nconst: 'nm0086658', name: 'Michael Blake' }],
    };
    const costner: PersonCacheRecord = {
      qid: 'Q11930',
      nconst: 'nm0000126',
      name: 'Kevin Costner',
      birth: { year: 1955, month: 1, day: 18, iso: '1955-01-18' },
      birth_precision: 11,
      death: null,
    };
    const rec = buildOneRecord(title, film, { Q11930: costner }, new Set(), new Set(), {}, {}, []);
    expect(rec.directors).toEqual(['Kevin Costner']);
    expect(rec.writers).toEqual(['Michael Blake']);
    expect(rec.dates.filter((d) => d.kind === 'birth').map((d) => d.person)).toEqual(['Kevin Costner']);
  });
});
