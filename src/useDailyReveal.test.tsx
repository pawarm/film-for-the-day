// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { readPref, writePref } from './prefs';
import { useDailyReveal, type OpenedFilm } from './useDailyReveal';

const film: OpenedFilm = {
  pick: {
    film: { id: 'tt0074958', title: 'Network', dates: [] },
    kind: 'wildcard',
    reasons: [],
    score: 0,
    has_exact: false,
  },
  shareUrl: 'https://example.test/?date=2026-12-05&film=tt0074958',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('daily reveal', () => {
  it('saves before the visual update, so an immediate reload stays revealed', () => {
    const { result } = renderHook(() => useDailyReveal('2026-12-05'));
    let update: (() => void) | undefined;
    expect(result.current.revealed).toBe(false);
    act(() =>
      result.current.reveal(film, (apply) => {
        update = apply;
      })
    );
    expect(readPref('revealedDay')).toBe('2026-12-05');
    expect(result.current.revealed).toBe(false);
    act(() => update?.());
    expect(result.current.revealed).toBe(true);
  });

  it('keeps the first opened pick across remounts and repeated reveals', () => {
    const first = renderHook(() => useDailyReveal('2026-12-05'));
    act(() => first.result.current.reveal(film));
    first.unmount();
    const second = renderHook(() => useDailyReveal('2026-12-05'));
    const other = { ...film, pick: { ...film.pick, film: { ...film.pick.film, id: 'tt0113277' } } };
    act(() => second.result.current.reveal(other));
    expect(second.result.current.openedFilm?.pick).toEqual(film.pick);
  });

  it('opens a new reveal for the next local date', () => {
    writePref('revealedDay', '2026-12-05');
    const { result, rerender } = renderHook(({ day }) => useDailyReveal(day), {
      initialProps: { day: '2026-12-05' },
    });
    expect(result.current.revealed).toBe(true);
    rerender({ day: '2026-12-06' });
    expect(result.current.revealed).toBe(false);
  });

  it('remembers the reveal in memory when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useDailyReveal('2026-12-05'));
    act(() => result.current.reveal(film));
    expect(result.current.revealed).toBe(true);
  });

  it('updates when another tab reveals the same day', () => {
    const { result } = renderHook(() => useDailyReveal('2026-12-05'));
    writePref('revealedDay', '2026-12-05');
    act(() => window.dispatchEvent(new StorageEvent('storage')));
    expect(result.current.revealed).toBe(true);
  });
});
