import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOneRecord } from '../build';
import { cardLinks, filmLinks } from '../links';
import { collect } from '../pick';
import { displayReasons, reasonSentence } from '../wording';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord } from '../types';
import { emptyFilmRecord, fetchFilmCredits, fetchFilmDetails } from '../wikidata';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubSparql(bindings: Array<Record<string, { value: string }>>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ results: { bindings } }), { status: 200 }))
  );
}

const person = (qid: string, name: string, month: number, day: number, year: number): PersonCacheRecord => ({
  qid,
  nconst: null,
  name,
  birth: { year, month, day, iso: `${year}-${month}-${day}` },
  birth_precision: 11,
  death: null,
});

const shining: ImportedTitle & { id: string } = { id: 'tt0081505', title: 'The Shining', year: 1980 };

const shiningFilm = (extra: Partial<FilmCacheRecord> = {}): FilmCacheRecord => ({
  ...emptyFilmRecord('tt0081505'),
  label_en: 'The Shining',
  directors: [{ qid: 'Q2001', name: 'Stanley Kubrick' }],
  authors: [{ qid: 'Q39829', name: 'Stephen King' }],
  cinematographers: [{ qid: 'Q1camera', name: 'John Alcott' }],
  editors: [{ qid: 'Q1edit', name: 'Ray Lovejoy' }],
  producers: [{ qid: 'Q2001', name: 'Stanley Kubrick' }],
  ...extra,
});

const people: Record<string, PersonCacheRecord> = {
  Q2001: person('Q2001', 'Stanley Kubrick', 7, 26, 1928),
  Q39829: person('Q39829', 'Stephen King', 9, 21, 1947),
  Q1camera: person('Q1camera', 'John Alcott', 11, 27, 1931),
  Q1edit: person('Q1edit', 'Ray Lovejoy', 7, 9, 1939),
};

describe('Crew and source authors', () => {
  it('sorts producers, cinematographers, editors and authors into their lists', async () => {
    const row = (rel: string, qid: string, name: string, links = '1') => ({
      imdb: { value: 'tt0081505' },
      rel: { value: rel },
      person: { value: `http://www.wikidata.org/entity/${qid}` },
      personLabel: { value: name },
      links: { value: links },
    });
    stubSparql([
      row('director', 'Q2001', 'Stanley Kubrick'),
      row('author', 'Q39829', 'Stephen King'),
      row('cinematographer', 'Q1camera', 'John Alcott'),
      row('editor', 'Q1edit', 'Ray Lovejoy'),
      row('producer', 'Q2001', 'Stanley Kubrick', '90'),
      row('producer', 'Qp1', 'Producer One', '5'),
      row('producer', 'Qp2', 'Producer Two', '4'),
      row('producer', 'Qp3', 'Producer Three', '3'),
    ]);
    const out = { tt0081505: emptyFilmRecord('tt0081505') };
    await fetchFilmCredits(['tt0081505'], out);
    const rec = out.tt0081505;
    expect(rec.authors?.map((p) => p.name)).toEqual(['Stephen King']);
    expect(rec.cinematographers?.map((p) => p.name)).toEqual(['John Alcott']);
    expect(rec.editors?.map((p) => p.name)).toEqual(['Ray Lovejoy']);
    // Best known first, and no more than three.
    expect(rec.producers?.map((p) => p.name)).toEqual(['Stanley Kubrick', 'Producer One', 'Producer Two']);
  });

  it('adds their birthdays, naming each person once in their main role', () => {
    const rec = buildOneRecord(shining, shiningFilm(), people);
    const births = rec.dates.filter((d) => d.kind === 'birth').map((d) => [d.person, d.role]);
    expect(births).toEqual([
      ['Stanley Kubrick', 'director'],
      ['Stephen King', 'author'],
      ['John Alcott', 'cinematographer'],
      ['Ray Lovejoy', 'editor'],
    ]);
    expect(rec.authors).toEqual(['Stephen King']);
    expect(rec.cinematographers).toEqual(['John Alcott']);
    expect(rec.editors).toEqual(['Ray Lovejoy']);
    expect(rec.producers).toEqual(['Stanley Kubrick']);
  });

  it('says how the source author is connected to the film', () => {
    const rec = buildOneRecord(shining, shiningFilm(), people);
    const [pick] = collect([rec], { year: 2026, month: 9, day: 21 });
    const reason = displayReasons(pick.reasons)[0];
    expect(reasonSentence(reason)).toBe(
      'Stephen King, whose work it is based on, was born 79 years ago today.'
    );
  });

  it('leaves out crew lists a film has none of', () => {
    const rec = buildOneRecord(shining, { ...emptyFilmRecord('tt0081505'), label_en: 'The Shining' }, {});
    expect(rec).not.toHaveProperty('authors');
    expect(rec).not.toHaveProperty('producers');
    expect(rec).not.toHaveProperty('links');
  });
});

describe('Links to other services', () => {
  it('reads Filmweb, TMDB and Wikipedia pages from Wikidata', async () => {
    const tt = { imdb: { value: 'tt0133093' } };
    stubSparql([
      { ...tt, filmweb: { value: '628' } },
      { ...tt, tmdb: { value: '603' } },
      {
        ...tt,
        article: { value: 'https://en.wikipedia.org/wiki/The_Matrix' },
        wiki: { value: 'https://en.wikipedia.org/' },
      },
      {
        ...tt,
        article: { value: 'https://pl.wikipedia.org/wiki/Matrix' },
        wiki: { value: 'https://pl.wikipedia.org/' },
      },
    ]);
    const out = { tt0133093: emptyFilmRecord('tt0133093') };
    await fetchFilmDetails(['tt0133093'], out);
    expect(out.tt0133093.links).toEqual({
      filmweb: 'https://www.filmweb.pl/film?Id=628',
      tmdb: 'https://www.themoviedb.org/movie/603',
      wikipedia_en: 'https://en.wikipedia.org/wiki/The_Matrix',
      wikipedia_pl: 'https://pl.wikipedia.org/wiki/Matrix',
    });
  });

  const links = {
    filmweb: 'https://www.filmweb.pl/film?Id=628',
    tmdb: 'https://www.themoviedb.org/movie/603',
    wikipedia_en: 'https://en.wikipedia.org/wiki/The_Matrix',
    wikipedia_pl: 'https://pl.wikipedia.org/wiki/Matrix',
  };

  it('shows Filmweb and Polish Wikipedia to a Polish home', () => {
    expect(filmLinks({ id: 'tt0133093', links }, 'PL').map((l) => [l.label, l.href])).toEqual([
      ['IMDb', 'https://www.imdb.com/title/tt0133093/'],
      ['Letterboxd', 'https://letterboxd.com/imdb/tt0133093/'],
      ['TMDB', links.tmdb],
      ['Filmweb', links.filmweb],
      ['Wikipedia', links.wikipedia_pl],
    ]);
  });

  it('shows English Wikipedia and no Filmweb elsewhere', () => {
    expect(filmLinks({ id: 'tt0133093', links }, 'US').map((l) => l.label)).toEqual([
      'IMDb',
      'Letterboxd',
      'TMDB',
      'Wikipedia',
    ]);
    expect(filmLinks({ id: 'tt0133093', links }, 'GB').at(-1)?.href).toBe(links.wikipedia_en);
  });

  it('keeps the card to IMDb, Letterboxd, and Filmweb for a Polish home', () => {
    expect(cardLinks({ id: 'tt0133093', links }, 'PL').map((l) => l.label)).toEqual([
      'IMDb',
      'Letterboxd',
      'Filmweb',
    ]);
    expect(cardLinks({ id: 'tt0133093', links }, 'US').map((l) => l.label)).toEqual([
      'IMDb',
      'Letterboxd',
    ]);
  });

  it('falls back to English Wikipedia, and to just IMDb and Letterboxd', () => {
    expect(
      filmLinks({ id: 'tt1', links: { wikipedia_en: 'https://en.wikipedia.org/wiki/X' } }, 'PL').at(-1)?.href
    ).toBe('https://en.wikipedia.org/wiki/X');
    expect(filmLinks({ id: 'tt1' }, 'WORLD').map((l) => l.label)).toEqual(['IMDb', 'Letterboxd']);
  });
});
