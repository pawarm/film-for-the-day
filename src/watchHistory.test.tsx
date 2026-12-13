// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { BACKUP_KIND, parseBackup } from './engine/backup';
import { collect } from './engine/pick';
import {
  mergeBackupHistory,
  readPref,
  readSuggestionFeedback,
  readWatchHistory,
  writePref,
} from './prefs';
import { useSeenFilms } from './useSeenFilms';
import { parseWatchedDay, type WatchedDay } from './watchHistory';

function screening(id = 'tt0113277', title = 'Heat', watchedAt = 1): WatchedDay {
  const pick = collect(
    [
      {
        id,
        title,
        year: 1995,
        type: 'movie',
        dates: [{ kind: 'premiere', date: '11-27', year: 1995, confidence: 'high' }],
      },
    ],
    { year: 2026, month: 11, day: 27 },
    0,
    'WORLD'
  )[0];
  return {
    kind: 'watched-day',
    version: 1,
    date: '2026-11-27',
    watchedAt,
    pick,
    source: 'My films',
    shareUrl: `https://example.test/?date=2026-11-27&film=${id}`,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('completed screenings', () => {
  it('merges a backup without replacing a newer screening', () => {
    const older = screening('tt0113277', 'Heat', 10);
    const newer = screening('tt0113277', 'Heat', 20);
    writePref('seenFilm.tt0113277', JSON.stringify(newer));
    const rollback = mergeBackupHistory({
      seenFilms: { tt0113277: 'Heat', tt0110912: 'Pulp Fiction' },
      watchedDays: { [older.date]: older },
    });
    expect(readWatchHistory()).toEqual({
      seenFilms: { tt0113277: 'Heat', tt0110912: 'Pulp Fiction' },
      watchedDays: { [newer.date]: newer },
    });
    rollback();
    expect(readWatchHistory().seenFilms).toEqual({ tt0113277: 'Heat' });
  });

  it('rolls back earlier writes if storage runs out during restore', () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.endsWith('tt0110912')) throw new Error('quota');
      setItem.call(this, key, value);
    });
    expect(() =>
      mergeBackupHistory({
        seenFilms: { tt0113277: 'Heat', tt0110912: 'Pulp Fiction' },
        watchedDays: {},
      })
    ).toThrow();
    expect(readWatchHistory().seenFilms).toEqual({});
  });

  it('stores the completed card and the seen mark in one immediate write', () => {
    const { result } = renderHook(useSeenFilms);
    const save = vi.spyOn(Storage.prototype, 'setItem');
    let update: (() => void) | undefined;
    const day = screening();
    act(() =>
      result.current.finishDay(day, (apply) => {
        update = apply;
      })
    );
    expect(save).toHaveBeenCalledTimes(1);
    expect(readWatchHistory().seenFilms).toEqual({ tt0113277: 'Heat' });
    expect(readWatchHistory().watchedDays[day.date]).toEqual(day);
    expect(result.current.watchedDays[day.date]).toBeUndefined();
    act(() => update?.());
    expect(result.current.watchedDays[day.date]).toEqual(day);
  });

  it('restores a completed card and removes it when the film is marked unseen', () => {
    const day = screening();
    writePref('seenFilm.tt0113277', JSON.stringify(day));
    const { result } = renderHook(useSeenFilms);
    expect(result.current.watchedDays[day.date]).toEqual(day);
    act(() => result.current.markUnseen('tt0113277'));
    expect(result.current.watchedDays[day.date]).toBeUndefined();
    expect(result.current.seenFilms).toEqual({});
    expect(readWatchHistory().watchedDays[day.date]).toBeUndefined();
  });

  it('preserves a completed record when another seen action is already queued', () => {
    const { result } = renderHook(useSeenFilms);
    const day = screening();
    let update: (() => void) | undefined;
    act(() =>
      result.current.finishDay(day, (apply) => {
        update = apply;
      })
    );
    act(() => result.current.markSeen(day.pick.film.id, day.pick.film.title));
    act(() => update?.());
    expect(parseWatchedDay(readPref('seenFilm.tt0113277')!, 'tt0113277')).toEqual(day);
    expect(result.current.watchedDays[day.date]).toEqual(day);
  });

  it('keeps both seen marks when two tabs finish different films on the same day', () => {
    const first = screening('tt0113277', 'Heat', 10);
    const second = screening('tt0110912', 'Pulp Fiction', 20);
    writePref('seenFilm.tt0113277', JSON.stringify(first));
    writePref('seenFilm.tt0110912', JSON.stringify(second));
    const state = readWatchHistory();
    expect(state.seenFilms).toEqual({ tt0113277: 'Heat', tt0110912: 'Pulp Fiction' });
    expect(state.watchedDays[first.date]).toEqual(second);
  });

  it('resolves simultaneous timestamps consistently, independent of key insertion order', () => {
    const first = screening('tt0113277', 'Heat', 10);
    const second = screening('tt0110912', 'Pulp Fiction', 10);
    writePref('seenFilm.tt0113277', JSON.stringify(first));
    writePref('seenFilm.tt0110912', JSON.stringify(second));
    expect(readWatchHistory().watchedDays[first.date]).toEqual(first);
    localStorage.clear();
    writePref('seenFilm.tt0110912', JSON.stringify(second));
    writePref('seenFilm.tt0113277', JSON.stringify(first));
    expect(readWatchHistory().watchedDays[first.date]).toEqual(first);
  });

  it('keeps completion reversible for the current visit when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(useSeenFilms);
    const day = screening();
    act(() => result.current.finishDay(day));
    expect(result.current.watchedDays[day.date]).toEqual(day);
    expect(result.current.seenFilms).toEqual({ tt0113277: 'Heat' });
    act(() => result.current.markUnseen('tt0113277'));
    expect(result.current.watchedDays[day.date]).toBeUndefined();
    expect(result.current.seenFilms).toEqual({});
  });

  it('respects a later undo from another tab before the animation updates', () => {
    const { result } = renderHook(useSeenFilms);
    const day = screening();
    let update: (() => void) | undefined;
    act(() =>
      result.current.finishDay(day, (apply) => {
        update = apply;
      })
    );
    writePref('seenFilm.tt0113277', null);
    act(() => update?.());
    expect(result.current.watchedDays[day.date]).toBeUndefined();
    expect(result.current.seenFilms).toEqual({});
  });

  it('keeps legacy title marks readable and ignores incomplete completion metadata', () => {
    writePref('seenFilm.tt0113277', 'Heat');
    writePref('seenFilm.tt8579674', '1917');
    expect(readWatchHistory().seenFilms).toEqual({ tt0113277: 'Heat', tt8579674: '1917' });
    expect(parseWatchedDay('null', 'tt0113277')).toBeNull();
    expect(parseWatchedDay('{', 'tt0113277')).toBeNull();
    expect(
      parseWatchedDay(JSON.stringify({ kind: 'watched-day', version: 1 }), 'tt0113277')
    ).toBeNull();
  });
});

describe('hidden films in backups', () => {
  it('adds hidden films and keeps existing local feedback for the same film', () => {
    const local = { title: 'Heat', choice: 'liked' };
    writePref('suggestionFeedback.tt0113277', JSON.stringify(local));
    const rollback = mergeBackupHistory({
      seenFilms: {},
      watchedDays: {},
      hiddenFilms: { tt0113277: 'Heat', tt0074958: 'Network' },
    });
    expect(readSuggestionFeedback()).toEqual({
      tt0113277: local,
      tt0074958: { title: 'Network', choice: 'dismissed' },
    });
    rollback();
    expect(readSuggestionFeedback()).toEqual({ tt0113277: local });
  });

  it('rolls back watched and hidden films together if a hidden film cannot be saved', () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.endsWith('suggestionFeedback.tt0133093')) throw new Error('quota');
      setItem.call(this, key, value);
    });
    expect(() =>
      mergeBackupHistory({
        seenFilms: { tt0113277: 'Heat' },
        watchedDays: {},
        hiddenFilms: { tt0074958: 'Network', tt0133093: 'The Matrix' },
      })
    ).toThrow('Backup history could not be saved.');
    expect(readWatchHistory().seenFilms).toEqual({});
    expect(readSuggestionFeedback()).toEqual({});
  });

  it('restores a version 1 backup created before hidden films were included', () => {
    const history = { seenFilms: { tt0113277: 'Heat' }, watchedDays: {} };
    const backup = parseBackup({ kind: BACKUP_KIND, version: 1, list: null, history });
    const network = { title: 'Network', choice: 'dismissed' };
    writePref('suggestionFeedback.tt0074958', JSON.stringify(network));
    mergeBackupHistory(backup.history);
    expect(readWatchHistory()).toEqual(history);
    expect(readSuggestionFeedback()).toEqual({ tt0074958: network });
  });

  it('rejects invalid hidden film entries in a backup', () => {
    expect(() =>
      parseBackup({
        kind: BACKUP_KIND,
        version: 1,
        list: null,
        history: { seenFilms: {}, watchedDays: {}, hiddenFilms: { invalid: 'Network' } },
      })
    ).toThrow('invalid hidden films');
  });
});
