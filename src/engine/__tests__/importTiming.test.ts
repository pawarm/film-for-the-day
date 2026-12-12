import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDatasetInBrowser } from '../build';
import { SharedCache } from '../storage';
import { emptyFilmRecord } from '../wikidata';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function emptyWikidata() {
  vi.useFakeTimers({ now: 0 });
  const requests: number[] = [];
  vi.stubGlobal('fetch', async () => {
    requests.push(Date.now());
    return Response.json({ results: { bindings: [] } });
  });
  return requests;
}

describe('import request spacing', () => {
  it('spaces out title lookups and finishes as soon as the last lookup misses', async () => {
    const requests = emptyWikidata();
    const build = buildDatasetInBrowser('test', [
      { title: 'Unknown A', id: null },
      { title: 'Unknown B', id: null },
    ]);
    await vi.runAllTimersAsync();
    expect((await build).dataset.titles).toEqual([]);
    expect(requests).toEqual([0, 400, 800, 1200, 1600, 2000, 2600, 3000, 3400, 3800, 4200, 4600]);
    expect(Date.now()).toBe(4600);
  });

  it('waits between people batches and skips the delay after the last batch', async () => {
    const requests = emptyWikidata();
    const cache = new SharedCache();
    const id = 'tt0000001';
    cache.films[id] = emptyFilmRecord(id);
    const build = buildDatasetInBrowser(
      'test',
      [{ title: 'Film', id, directors: [{ nconst: 'nm0000001' }, { qid: 'Q123' }] }],
      { cache }
    );
    await vi.runAllTimersAsync();
    expect((await build).dataset.titles).toHaveLength(1);
    expect(requests).toEqual([0, 800]);
    expect(Date.now()).toBe(800);
  });
});
