// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DateSwitch } from '../DateSwitch';
import { WEEKDAYS, weekdayMon0 } from '../../engine/calendar';

afterEach(cleanup);

const november = { year: 2026, month: 11, day: 28 };
const today = { year: 2026, month: 12, day: 3 };

function renderSwitch() {
  const onPickDate = vi.fn();
  render(
    <div>
      <DateSwitch selectedDate={november} today={today} onPickDate={onPickDate} />
      <button type="button">Outside</button>
    </div>
  );
  return { onPickDate, button: screen.getByRole('button', { name: /^Choose a date/ }) };
}

describe('DateSwitch', () => {
  it('shows the day, and a month grid in the page rather than a system calendar', () => {
    const { button } = renderSwitch();
    expect(button.querySelector('.date-label-full')?.textContent).toBe('Sat 28 Nov 2026');
    expect(button.querySelector('.date-label-compact')?.textContent).toBe('Sat 28 Nov');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'November 2026' })).toBeTruthy();
    expect(
      screen
        .getByRole('gridcell', { name: /^Saturday 28 November 2026/ })
        .getAttribute('aria-selected')
    ).toBe('true');
  });

  it('picks a day and closes', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('gridcell', { name: 'Sunday 15 November 2026' }));
    expect(onPickDate).toHaveBeenCalledWith({ year: 2026, month: 11, day: 15 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves to the next month without choosing', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(onPickDate).not.toHaveBeenCalled();
  });

  it('closes when focus leaves, and stays open while focus is inside', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    act(() => {
      screen.getByRole('button', { name: 'Today' }).focus();
    });
    expect(screen.getByRole('dialog')).toBeTruthy();

    act(() => {
      document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(screen.getByRole('dialog')).toBeTruthy();

    act(() => {
      screen.getByRole('button', { name: 'Outside' }).focus();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onPickDate).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('stays open when the keyboard moves into the next month', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    for (let step = 0; step < 4; step += 1) {
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    }
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(onPickDate).not.toHaveBeenCalled();
  });

  it('closes on Escape and on a click outside, without choosing', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onPickDate).not.toHaveBeenCalled();

    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names a day without a film, but not one that cannot be picked', () => {
    render(
      <DateSwitch
        selectedDate={november}
        today={today}
        onPickDate={() => {}}
        hasMatch={(d) => d.day === 15}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /^Choose a date/ }));
    const withFilm = screen.getByRole('gridcell', { name: 'Sunday 15 November 2026' });
    expect(withFilm.querySelector('.date-dot.is-on')).toBeTruthy();
    const without = screen.getByRole('gridcell', { name: 'Saturday 28 November 2026, no film' });
    expect(without.querySelector('.date-dot.is-on')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    const future = screen.getByRole('gridcell', { name: 'Friday 4 December 2026' });
    expect((future as HTMLButtonElement).disabled).toBe(true);
  });

  it('jumps back to today', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onPickDate).toHaveBeenCalledWith(today);
  });

  it('keeps the year on the compact label when the day is not this year', () => {
    const earlier = { year: today.year - 2, month: 3, day: 4 };
    const weekday = WEEKDAYS[weekdayMon0(earlier)].slice(0, 3);
    render(<DateSwitch selectedDate={earlier} today={today} onPickDate={() => {}} />);
    expect(
      screen.getByRole('button', { name: /^Choose a date/ }).querySelector('.date-label-compact')
        ?.textContent
    ).toBe(`${weekday} 4 Mar ${earlier.year}`);
  });
});
