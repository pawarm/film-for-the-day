// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { readPref, readSeenFilms, writePref } from './prefs';
import { useSeenFilms } from './useSeenFilms';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('watched films', () => {
  it('restores film keys including legacy backup IDs and ignores unrelated preferences', () => {
    writePref('seenFilm.tt0113277', 'Heat');
    writePref('seenFilm.', 'Invalid');
    writePref('seenFilm.constructor', 'Legacy film');
    writePref('seenFilm.tt123', '');
    writePref('theme', 'dark');
    expect(readSeenFilms()).toEqual({
      tt0113277: 'Heat',
      tt123: 'tt123',
      constructor: 'Legacy film',
    });
  });

  it('persists individual marks and reverses one without losing other films', () => {
    const { result } = renderHook(useSeenFilms);
    act(() => result.current.markSeen('tt0113277', 'Heat'));
    act(() => result.current.markSeen('tt0110912', 'Pulp Fiction'));
    act(() => result.current.markUnseen('tt0113277'));
    expect(readSeenFilms()).toEqual({ tt0110912: 'Pulp Fiction' });
    expect(result.current.seenFilms).toEqual({ tt0110912: 'Pulp Fiction' });
    expect(readPref('seenFilm.tt0113277')).toBeNull();
  });

  it('persists before a delayed visual update', () => {
    const { result } = renderHook(useSeenFilms);
    let pendingUpdate: (() => void) | undefined;
    act(() =>
      result.current.markSeen('tt0113277', 'Heat', (update) => {
        pendingUpdate = update;
      })
    );
    expect(readSeenFilms()).toEqual({ tt0113277: 'Heat' });
    expect(result.current.seenFilms).toEqual({});
    act(() => pendingUpdate?.());
    expect(result.current.seenFilms).toEqual({ tt0113277: 'Heat' });
  });

  it('respects a later edit from another tab while a transition is pending', () => {
    const { result } = renderHook(useSeenFilms);
    let pendingUpdate: (() => void) | undefined;
    act(() =>
      result.current.markSeen('tt0113277', 'Heat', (update) => {
        pendingUpdate = update;
      })
    );
    writePref('seenFilm.tt0113277', null);
    writePref('seenFilm.tt0110912', 'Pulp Fiction');
    act(() => pendingUpdate?.());
    expect(result.current.seenFilms).toEqual({ tt0110912: 'Pulp Fiction' });
  });

  it('refreshes marks made in another tab', () => {
    const { result } = renderHook(useSeenFilms);
    writePref('seenFilm.tt0113277', 'Heat');
    act(() => window.dispatchEvent(new StorageEvent('storage')));
    expect(result.current.seenFilms).toEqual({ tt0113277: 'Heat' });
    writePref('seenFilm.tt0113277', null);
    act(() => window.dispatchEvent(new StorageEvent('storage')));
    expect(result.current.seenFilms).toEqual({});
  });

  it('keeps marks reversible for the current visit when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(useSeenFilms);
    act(() => result.current.markSeen('tt0113277', 'Heat'));
    expect(result.current.seenFilms).toEqual({ tt0113277: 'Heat' });
    act(() => result.current.markUnseen('tt0113277'));
    expect(result.current.seenFilms).toEqual({});
  });
});
