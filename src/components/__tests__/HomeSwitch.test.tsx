// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HomeSwitch } from '../HomeSwitch';
import type { HomeRegion } from '../../engine/region';

afterEach(cleanup);

function renderSwitch(homeRegion: HomeRegion = 'PL') {
  const onChange = vi.fn();
  render(
    <div>
      <HomeSwitch homeRegion={homeRegion} onChange={onChange} />
      <button type="button">Outside</button>
    </div>
  );
  return { onChange, button: screen.getByRole('button', { name: /^Home country/ }) };
}

describe('HomeSwitch', () => {
  it('shows a code in the bar and full names in the menu', () => {
    const { button } = renderSwitch('GB');
    expect(button.textContent).toBe('UK');
    expect(button.getAttribute('aria-label')).toBe('Home country, United Kingdom');
    expect(button.title).toBe('UK premieres and UK holidays');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('option', { name: 'Poland' }).textContent).toBe('Poland');
    expect(screen.getByRole('option', { name: 'United States' }).textContent).toBe('United States');
    const uk = screen.getByRole('option', { name: 'United Kingdom' });
    expect(uk.textContent).toBe('United Kingdom');
    expect(uk.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('option', { name: 'World' }).textContent).toBe('World');
  });

  it('spells World, which has no country code', () => {
    const { button } = renderSwitch('WORLD');
    expect(button.textContent).toBe('World');
    expect(button.getAttribute('aria-label')).toBe('Home country, World');
  });

  it('reports the chosen country and closes', () => {
    const { onChange, button } = renderSwitch('PL');
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('option', { name: 'United States' }));
    expect(onChange).toHaveBeenCalledWith('US');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes when focus leaves, and stays open while focus is inside', () => {
    const { onChange, button } = renderSwitch('PL');
    fireEvent.click(button);
    act(() => {
      screen.getByRole('option', { name: 'United States' }).focus();
    });
    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      screen.getByRole('button', { name: 'Outside' }).focus();
    });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and on a click outside, without choosing', () => {
    const { onChange, button } = renderSwitch('PL');
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
