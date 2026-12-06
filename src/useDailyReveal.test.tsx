// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { readPref, writePref } from './prefs';
import { useDailyReveal } from './useDailyReveal';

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
      result.current.reveal((apply) => {
        update = apply;
      })
    );
    expect(readPref('revealedDay')).toBe('2026-12-05');
    expect(result.current.revealed).toBe(false);
    act(() => update?.());
    expect(result.current.revealed).toBe(true);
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
    act(() => result.current.reveal());
    expect(result.current.revealed).toBe(true);
  });

  it('updates when another tab reveals the same day', () => {
    const { result } = renderHook(() => useDailyReveal('2026-12-05'));
    writePref('revealedDay', '2026-12-05');
    act(() => window.dispatchEvent(new StorageEvent('storage')));
    expect(result.current.revealed).toBe(true);
  });
});
