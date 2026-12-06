import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FilmCacheRecord, PersonCacheRecord } from './engine/types';

const coreFails = { value: false };

vi.mock('./engine/wikidata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./engine/wikidata')>();
  type Out = Record<string, FilmCacheRecord>;
  return {
    ...actual,
    fetchFilmCore: vi.fn(async (ids: string[], out: Out) => {
      if (coreFails.value) throw new Error('Wikidata SPARQL failed: HTTP 502');
      const rec = out[ids[0]];
      rec.label_en = 'Spirited Away';
      rec.releases.push({
        date: { year: 2001, month: 7, day: 20, iso: '2001-07-20' },
        precision: 11,
        place: 'Japan',
        country: 'Japan',
      });
    }),
    fetchFilmCredits: vi.fn(async (ids: string[], out: Out) => {
      out[ids[0]].directors.push({ qid: 'Q55400', nconst: 'nm0594503', name: 'Hayao Miyazaki' });
      out[ids[0]].credits_enriched = true;
    }),
    fetchFilmSubjects: vi.fn(async () => {}),
    fetchFilmDetails: vi.fn(async () => {}),
    fetchPeople: vi.fn(async (): Promise<Record<string, PersonCacheRecord>> => ({
      nm0594503: {
        qid: 'Q55400',
        nconst: 'nm0594503',
        name: 'Hayao Miyazaki',
        birth: { year: 1941, month: 1, day: 5, iso: '1941-01-05' },
        death: null,
      },
    })),
    fetchPeopleByQid: vi.fn(async () => ({})),
  };
});

const cache = {
  films: {} as Record<string, FilmCacheRecord>,
  people: {} as Record<string, PersonCacheRecord>,
  personByNconst(n: string) {
    return this.people[n] ?? null;
  },
  save: vi.fn(async () => {}),
};

vi.mock('./engine/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./engine/storage')>()),
  SharedCache: { load: async () => cache },
}));

const { loadSharedFilm } = await import('./sharedFilm');

beforeEach(() => {
  coreFails.value = false;
  cache.films = {};
  cache.people = {};
  cache.save.mockClear();
});

describe('loadSharedFilm', () => {
  it('reports the film part by part, then saves the whole of it', async () => {
    const steps: Array<{ title: string | null; credits: boolean; facts: boolean; dates: number }> =
      [];
    const film = await loadSharedFilm('tt0245429', ({ film, pending }) =>
      steps.push({
        title: film?.title ?? null,
        credits: pending.credits,
        facts: pending.facts,
        dates: film?.dates?.length ?? 0,
      })
    );

    // Nothing known at first; the title and premiere arrive while credits are still on their way.
    expect(steps[0]).toEqual({ title: null, credits: true, facts: true, dates: 0 });
    expect(steps).toContainEqual(
      expect.objectContaining({ title: 'Spirited Away', credits: true })
    );
    // The last report has nothing pending, and the director's birthday has joined the dates.
    expect(steps.at(-1)).toMatchObject({ credits: false, facts: false });
    expect(film?.dates?.some((d) => d.kind === 'birth' && d.person === 'Hayao Miyazaki')).toBe(
      true
    );
    expect(cache.films.tt0245429?.label_en).toBe('Spirited Away');
    expect(cache.save).toHaveBeenCalledTimes(1);
  });

  it('gives up without the title and premieres, and saves nothing', async () => {
    coreFails.value = true;
    await expect(loadSharedFilm('tt0245429', () => {})).rejects.toThrow('502');
    expect(cache.films).toEqual({});
    expect(cache.save).not.toHaveBeenCalled();
  });

  it('builds a saved film at once and only fetches missing people', async () => {
    const wikidata = await import('./engine/wikidata');
    await loadSharedFilm('tt0245429', () => {});
    vi.mocked(wikidata.fetchFilmCore).mockClear();
    vi.mocked(wikidata.fetchPeople).mockClear();

    const steps: Array<string | null> = [];
    await loadSharedFilm('tt0245429', ({ film }) => steps.push(film?.title ?? null));
    expect(steps[0]).toBe('Spirited Away');
    expect(wikidata.fetchFilmCore).not.toHaveBeenCalled();
    expect(wikidata.fetchPeople).not.toHaveBeenCalled();
  });
});
