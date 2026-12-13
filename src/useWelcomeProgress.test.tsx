// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useWelcomeProgress } from './useWelcomeProgress';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('keeps the first visit and welcome completion across visits', () => {
  const first = renderHook(() => useWelcomeProgress('2026-12-07'));
  expect(first.result.current.complete).toBe(false);
  act(() => first.result.current.completeWelcome());
  first.unmount();
  const second = renderHook(() => useWelcomeProgress('2026-12-08'));
  expect(second.result.current.firstVisit).toBe('2026-12-07');
  expect(second.result.current.complete).toBe(true);
});
