// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { StoredList } from './engine/storage';
import type { TitleRecord } from './engine/types';
import { useRecommendations } from './useRecommendations';

const date = { year: 2026, month: 7, day: 1 };

function film(id: string, title: string): TitleRecord {
  return { id, title, dates: [{ kind: 'premiere', date: '07-01', year: 2000 }] };
}

function list(titles: TitleRecord[], isBuiltin = false): StoredList {
  const name = isBuiltin ? 'sample' : 'watchlist';
  return {
    name,
    titles: [],
    dataset: { meta: { list: name, title_count: titles.length }, titles },
    updatedAt: '',
    isBuiltin,
  };
}

function options(
  activeList: StoredList,
  collection: StoredList | null
): Parameters<typeof useRecommendations>[0] {
  return {
    activeList,
    collection,
    includeCollection: true,
    homeRegion: 'PL',
    sharedTicketHome: null,
    seenFilms: {},
    feedback: {},
  };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('recommendations', () => {
  it('uses the collection after the last personal match only when fallback is enabled', () => {
    const personal = film('tt0000001', 'Personal pick');
    const fallback = film('tt0000002', 'Collection pick');
    const initialProps = options(list([personal]), list([fallback], true));
    const { result, rerender } = renderHook(useRecommendations, { initialProps });
    const recommend = () => result.current.getRecommendations(date);

    expect(recommend()).toMatchObject({ picks: [{ film: personal }], usingCollection: false });

    const seenFilms = { [personal.id]: personal.title };
    rerender({ ...initialProps, seenFilms });
    expect(recommend()).toMatchObject({
      picks: [{ film: fallback }],
      usingCollection: true,
      exhausted: false,
    });

    rerender({ ...initialProps, seenFilms, includeCollection: false });
    expect(result.current.hasMatch(date)).toBe(false);
    expect(recommend()).toEqual({
      picks: [],
      usingCollection: false,
      exhausted: true,
      dismissedPicks: false,
    });
  });

  it('waits for the collection before using an undated personal pick', () => {
    const undated: TitleRecord = { id: 'tt0000001', title: 'Undated', dates: [] };
    const fallback = film('tt0000002', 'Collection pick');
    const collection = list([fallback], true);
    const initialProps = options(list([undated]), null);
    const { result, rerender } = renderHook(useRecommendations, { initialProps });
    const recommend = () => result.current.getRecommendations(date);

    expect(recommend()).toMatchObject({ picks: [], usingCollection: true });
    expect(result.current.hasMatch(date)).toBe(false);

    rerender({ ...initialProps, collection });
    expect(recommend()).toMatchObject({ picks: [{ film: fallback }], usingCollection: true });
    expect(result.current.hasMatch(date)).toBe(true);

    rerender({ ...initialProps, collection, seenFilms: { [fallback.id]: fallback.title } });
    expect(result.current.hasMatch(date)).toBe(true);
    expect(recommend()).toMatchObject({
      picks: [{ film: undated, kind: 'wildcard' }],
      usingCollection: false,
    });
  });

  it('skips watched and hidden films in place and distinguishes exhaustion with hidden picks', () => {
    const first = film('tt0000001', 'First pick');
    const second = film('tt0000002', 'Second pick');
    const initialProps = { ...options(list([first, second]), null), includeCollection: false };
    const { result, rerender } = renderHook(useRecommendations, { initialProps });
    const schedule = result.current.ownSchedule(date.year);
    const recommend = () => result.current.getRecommendations(date);

    expect(recommend().picks.map(({ film }) => film.id)).toEqual([first.id, second.id]);

    const watched = { ...initialProps, seenFilms: { [first.id]: first.title } };
    rerender(watched);
    expect(recommend().picks.map(({ film }) => film.id)).toEqual([second.id]);

    rerender({
      ...watched,
      feedback: { [second.id]: { title: second.title, choice: 'dismissed' } },
    });
    expect(recommend()).toMatchObject({ picks: [], exhausted: true, dismissedPicks: true });

    rerender(watched);
    expect(recommend().picks.map(({ film }) => film.id)).toEqual([second.id]);
    expect(result.current.ownSchedule(date.year)).toBe(schedule);
  });

  it('uses the shared ticket region and its original pick regardless of viewing history', () => {
    const polish = { ...film('tt0000001', 'Polish pick'), collection_regions: ['PL'] };
    const american = { ...film('tt0000002', 'US pick'), collection_regions: ['US'] };
    const collection = list([polish, american], true);
    const { result } = renderHook(() =>
      useRecommendations({
        ...options(collection, collection),
        sharedTicketHome: 'US',
        seenFilms: { [american.id]: american.title },
      })
    );

    expect(result.current.getRecommendations(date)).toMatchObject({ picks: [{ film: polish }] });
    expect(result.current.ticketSchedule.day(date)?.pick?.film).toEqual(american);
  });
});
