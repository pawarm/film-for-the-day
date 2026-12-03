// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Topbar } from '../Topbar';

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('Topbar', () => {
  it('keeps how far away the day is, and Back to today, without a pointer', () => {
    const onBackToToday = vi.fn();
    render(
      <Topbar
        view="card"
        selectedDate={{ year: 2026, month: 12, day: 5 }}
        today={{ year: 2026, month: 12, day: 11 }}
        daysFromToday={-6}
        listLabel="Sample list · add yours"
        homeRegion="WORLD"
        onHomeRegionChange={() => {}}
        onPickDate={() => {}}
        onBackToToday={onBackToToday}
        onToggleView={() => {}}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: '6 days ago · Back to today' })).toBeTruthy();
  });

  it('keeps a space on both sides of the dot before add yours', () => {
    render(
      <Topbar
        view="card"
        selectedDate={{ year: 2026, month: 12, day: 3 }}
        today={{ year: 2026, month: 12, day: 3 }}
        daysFromToday={0}
        listLabel="Sample list · add yours"
        homeRegion="WORLD"
        onHomeRegionChange={() => {}}
        onPickDate={() => {}}
        onBackToToday={() => {}}
        onToggleView={() => {}}
        onShowCard={() => {}}
      />
    );
    const hint = document.querySelector('.topbar-hint');
    // A regular space, the dot, then the same space. The hint's white-space keeps the first one.
    expect(hint?.textContent).toBe(' · add yours');
    const list = screen.getByRole('button', { name: 'Sample list · add yours' });
    expect(list.querySelector('.topbar-list-name')?.textContent).toBe('Sample list');
  });
});
