import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOneRecord } from '../build';
import { dropStaleLabels } from '../storage';
import type { FilmCacheRecord, PersonCacheRecord } from '../types';
import { fetchFilmData, LABELS_VERSION } from '../wikidata';

const uri = (qid: string) => ({ value: `http://www.wikidata.org/entity/${qid}` });
const lit = (value: string) => ({ value });

/** Answers the three film queries in order: labels and releases, credits, subjects. */
function mockSparql(responses: Array<Array<Record<string, { value: string }>>>) {
  const queries: string[] = [];
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    queries.push(new URLSearchParams(String(init?.body)).get('query') || '');
    const bindings = responses[queries.length - 1] ?? [];
    return new Response(JSON.stringify({ results: { bindings } }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return queries;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Wikidata labels', () => {
  it('uses the "mul" label as the English title when there is no "en" label', async () => {
    const queries = mockSparql([
      [
        // Pulp Fiction: only a multilingual label.
        { imdb: lit('tt0110912'), item: uri('Q104123'), itemLabelMul: lit('Pulp Fiction') },
        // Shawshank: a Polish label plus the multilingual one.
        {
          imdb: lit('tt0111161'),
          item: uri('Q172241'),
          itemLabelPl: lit('Skazani na Shawshank'),
          itemLabelMul: lit('The Shawshank Redemption'),
        },
      ],
      [
        // The label service hands back the bare Q-id when no language matches.
        {
          imdb: lit('tt0110912'),
          rel: lit('cast'),
          person: uri('Q2680'),
          personLabel: lit('Q2680'),
        },
      ],
      [],
    ]);

    const films = await fetchFilmData(['tt0110912', 'tt0111161']);

    expect(films.tt0110912.label_en).toBe('Pulp Fiction');
    expect(films.tt0111161.label_en).toBe('The Shawshank Redemption');
    expect(films.tt0111161.label_pl).toBe('Skazani na Shawshank');
    expect(films.tt0110912.cast[0]).toMatchObject({ qid: 'Q2680', name: null });
    expect(films.tt0110912.labels_version).toBe(LABELS_VERSION);
    for (const q of queries) {
      expect(q).not.toContain('"en,pl"');
    }
    expect(queries.join('\n')).toContain('wikibase:language "en,mul,pl"');
  });

  it('prefers "en" over "mul" when both exist', async () => {
    mockSparql([
      [
        {
          imdb: lit('tt0080684'),
          item: uri('Q181795'),
          itemLabelEn: lit('The Empire Strikes Back'),
          itemLabelMul: lit('Star Wars: Episode V'),
        },
      ],
      [],
      [],
    ]);
    const films = await fetchFilmData(['tt0080684']);
    expect(films.tt0080684.label_en).toBe('The Empire Strikes Back');
  });
});

describe('Voice casts', () => {
  it('uses voice actors as the cast, after anyone credited on screen', async () => {
    const queries = mockSparql([
      [
        { imdb: lit('tt0245429'), item: uri('Q155653'), itemLabelEn: lit('Spirited Away') },
        { imdb: lit('tt0133093'), item: uri('Q83495'), itemLabelEn: lit('The Matrix') },
      ],
      [
        // Animated: voices only.
        // Better-known people (more Wikipedia articles) go first.
        {
          imdb: lit('tt0245429'),
          rel: lit('voice'),
          person: uri('Q2'),
          personLabel: lit('Miyu Irino'),
          links: lit('12'),
        },
        {
          imdb: lit('tt0245429'),
          rel: lit('voice'),
          person: uri('Q1'),
          personLabel: lit('Rumi Hiiragi'),
          links: lit('20'),
          characterLabel: lit('Chihiro (fictional character)'),
        },
        // Live action with a voice role: the on-screen cast leads.
        {
          imdb: lit('tt0133093'),
          rel: lit('voice'),
          person: uri('Q3'),
          personLabel: lit('A Voice'),
        },
        {
          imdb: lit('tt0133093'),
          rel: lit('cast'),
          person: uri('Q4'),
          personLabel: lit('Keanu Reeves'),
        },
      ],
      [],
    ]);
    const films = await fetchFilmData(['tt0245429', 'tt0133093']);
    expect(films.tt0245429.cast.map((c) => c.name)).toEqual(['Rumi Hiiragi', 'Miyu Irino']);
    expect(films.tt0245429.cast[0].character).toBe('Chihiro');
    expect(films.tt0133093.cast.map((c) => c.name)).toEqual(['Keanu Reeves', 'A Voice']);
    expect(queries[1]).toContain('P725');
    expect(queries[1]).toContain('P453');
  });
});

describe('Names that are bare Q-ids', () => {
  const film = (cast: FilmCacheRecord['cast']): FilmCacheRecord => ({
    id: 'tt5013056',
    label_en: 'Dunkirk',
    releases: [],
    directors: cast,
    writers: [],
    composers: [],
    cast: [],
    subjects: [],
  });

  it('takes the name from the people cache instead of the Q-id', () => {
    const people: Record<string, PersonCacheRecord> = {
      Q25191: {
        qid: 'Q25191',
        name: 'Christopher Nolan',
        birth: { year: 1970, month: 7, day: 30, iso: '1970-07-30' },
        birth_precision: 11,
      },
    };
    const rec = buildOneRecord(
      { id: 'tt5013056', title: 'Dunkirk', year: 2017 },
      film([{ qid: 'Q25191', name: 'Q25191' }]),
      people
    );
    expect(rec.directors).toEqual(['Christopher Nolan']);
    expect(rec.dates.find((d) => d.kind === 'birth')?.person).toBe('Christopher Nolan');
  });

  it('skips a person with no real name rather than writing "Q25191 was born"', () => {
    const people: Record<string, PersonCacheRecord> = {
      Q25191: {
        qid: 'Q25191',
        name: 'Q25191',
        birth: { year: 1970, month: 7, day: 30, iso: '1970-07-30' },
        birth_precision: 11,
      },
    };
    const rec = buildOneRecord(
      { id: 'tt5013056', title: 'Dunkirk', year: 2017 },
      film([{ qid: 'Q25191', name: 'Q25191' }]),
      people
    );
    expect(rec.directors).toEqual([]);
    expect(rec.dates.some((d) => d.kind === 'birth')).toBe(false);
  });
});

describe('dropStaleLabels', () => {
  it('drops films fetched before the label fix and people named by Q-id', () => {
    const base = {
      releases: [],
      directors: [],
      writers: [],
      composers: [],
      cast: [],
      subjects: [],
    };
    const { films, people } = dropStaleLabels(
      {
        old: { id: 'old', label_pl: 'Skazani na Shawshank', ...base },
        fresh: { id: 'fresh', label_en: 'Pulp Fiction', labels_version: LABELS_VERSION, ...base },
      },
      {
        Q25191: { qid: 'Q25191', name: 'Q25191' },
        Q2680: { qid: 'Q2680', name: 'Bruce Willis' },
        nm0000001: { nconst: 'nm0000001', unmatched: true },
      },
      LABELS_VERSION
    );
    expect(Object.keys(films)).toEqual(['fresh']);
    expect(Object.keys(people).sort()).toEqual(['Q2680', 'nm0000001']);
  });
});
