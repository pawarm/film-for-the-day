// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayStrip } from '../DayStrip';
import type { CalDate } from '../../engine/calendar';

afterEach(cleanup);

const selected: CalDate = { year: 2026, month: 12, day: 17 };
const today: CalDate = { year: 2026, month: 12, day: 20 };

function renderStrip(hasMatch: (date: CalDate) => boolean = () => false) {
  const onSelect = vi.fn();
  render(
    <DayStrip
      selectedDate={selected}
      today={today}
      active
      showOnPhone
      hasMatch={hasMatch}
      onSelect={onSelect}
    />
  );
  return { onSelect };
}

describe('DayStrip', () => {
  it('keeps only the selected day in the tab order, and the others clickable', () => {
    const { onSelect } = renderStrip();
    const days = screen.getAllByRole('button');
    expect(days.length).toBeGreaterThan(1);
    const stops = days.filter((day) => day.tabIndex >= 0);
    expect(stops).toHaveLength(1);
    expect(stops[0].getAttribute('aria-current')).toBe('date');
    expect(stops[0].classList.contains('is-selected')).toBe(true);

    const earlier = days.find((day) => day.tabIndex < 0);
    expect(earlier).toBeTruthy();
    fireEvent.click(earlier!);
    expect(onSelect).toHaveBeenCalled();
    expect(onSelect.mock.calls[0][0]).not.toEqual(selected);
  });

  it('names a day that has a film, and today, without naming the film', () => {
    renderStrip((date) => date.day === 16 || date.day === 17);
    const selectedDay = document.querySelector('.strip-day.is-selected');
    const todayDay = document.querySelector('.strip-day.is-today');
    expect(selectedDay?.getAttribute('aria-label')).toMatch(/17 December 2026, has a film$/);
    expect(selectedDay?.getAttribute('aria-label')).not.toMatch(/today/);
    expect(todayDay?.getAttribute('aria-label')).toMatch(/20 December 2026, today$/);
    expect(todayDay?.getAttribute('aria-label')).not.toMatch(/has a film/);

    const withFilm = screen.getByRole('button', { name: /16 December 2026, has a film$/ });
    expect(withFilm.querySelector('.strip-dot.is-on')).toBeTruthy();
    const plain = screen.getByRole('button', { name: /15 December 2026$/ });
    expect(plain.getAttribute('aria-label')).not.toMatch(/has a film/);
    expect(plain.querySelector('.strip-dot.is-on')).toBeNull();
    expect(screen.queryByRole('button', { name: /which film|preview/i })).toBeNull();
  });
});
