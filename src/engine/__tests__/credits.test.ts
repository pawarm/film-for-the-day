import { describe, expect, it } from 'vitest';
import { buildOneRecord } from '../build';
import { creditByline, mergePeople } from '../credits';
import { collect } from '../pick';
import type { ImportedTitle, PersonCacheRecord } from '../types';
import { emptyFilmRecord } from '../wikidata';
import { reasonSentence } from '../wording';

describe('mergePeople', () => {
  it('treats a bare name and an identified credit as one person, and keeps the ids', () => {
    const merged = mergePeople([
      [{ name: 'Kevin Costner' }],
      [{ qid: 'Q11930', nconst: 'nm0000126', name: 'Kevin Costner', character: 'John Dunbar' }],
    ]);
    expect(merged).toEqual([
      { name: 'Kevin Costner', qid: 'Q11930', nconst: 'nm0000126', character: 'John Dunbar' },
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
    expect(
      mergePeople([[{ name: 'A' }, { name: 'A' }, { name: 'B' }]], 2).map((p) => p.name)
    ).toEqual(['A', 'B']);
  });
});

describe('creditByline', () => {
  it('names the first two directors, each once', () => {
    expect(creditByline(['Kevin Costner', 'Kevin Costner'])).toBe('Kevin Costner');
    expect(creditByline(['Joel Coen', 'Ethan Coen'])).toBe('Joel Coen, Ethan Coen');
    expect(creditByline(['A', 'B', 'C'])).toBe('A, B');
  });

  it('is empty without a director', () => {
    expect(creditByline([])).toBeNull();
    expect(creditByline(null)).toBeNull();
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
    expect(rec.dates.filter((d) => d.kind === 'birth').map((d) => d.person)).toEqual([
      'Kevin Costner',
    ]);
  });

  it('keeps the character a lead plays on their birthday', () => {
    const title: ImportedTitle & { id: string } = {
      id: 'tt0081505',
      title: 'The Shining',
      year: 1980,
    };
    const film = {
      ...emptyFilmRecord('tt0081505'),
      cast: [{ qid: 'Q39792', name: 'Jack Nicholson', character: 'Jack Torrance' }],
    };
    const nicholson: PersonCacheRecord = {
      qid: 'Q39792',
      name: 'Jack Nicholson',
      birth: { year: 1937, month: 4, day: 22, iso: '1937-04-22' },
      birth_precision: 11,
      death: null,
    };
    const rec = buildOneRecord(
      title,
      film,
      { Q39792: nicholson },
      new Set(),
      new Set(),
      {},
      {},
      []
    );
    expect(rec.dates.find((d) => d.kind === 'birth')).toMatchObject({
      person: 'Jack Nicholson',
      role: 'cast',
      character: 'Jack Torrance',
    });
    const [pick] = collect([rec], { year: 2026, month: 4, day: 22 });
    expect(reasonSentence(pick.reasons[0])).toBe(
      'Jack Nicholson, who plays Jack Torrance, was born 89 years ago today.'
    );
  });
});
