// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DateSwitch } from '../DateSwitch';
import { todayCalDate } from '../../engine/calendar';

afterEach(cleanup);

const november = { year: 2026, month: 11, day: 28 };

function renderSwitch() {
  const onPickDate = vi.fn();
  render(
    <div>
      <DateSwitch selectedDate={november} onPickDate={onPickDate} />
      <button type="button">Outside</button>
    </div>
  );
  return { onPickDate, button: screen.getByRole('button', { name: /^Choose a date/ }) };
}

describe('DateSwitch', () => {
  it('shows the day, and a month grid in the page rather than a system calendar', () => {
    const { button } = renderSwitch();
    expect(button.textContent).toBe('Sat 28 Nov 2026');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'November 2026' })).toBeTruthy();
    expect(
      screen.getByRole('gridcell', { name: /^Saturday 28 November 2026/ }).getAttribute('aria-selected')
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

  it('jumps back to today', () => {
    const { onPickDate, button } = renderSwitch();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onPickDate).toHaveBeenCalledWith(todayCalDate());
  });
});
