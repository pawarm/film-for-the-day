// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeSwitch } from '../ThemeSwitch';

function mockScheme(light: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: light && query.includes('light'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

const button = () => screen.getByRole('button', { name: /^Appearance/ });

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeSwitch', () => {
  it('names Auto for the device scheme, and lists Light, Dark, and Auto', () => {
    mockScheme(false);
    render(<ThemeSwitch />);
    expect(button().getAttribute('aria-label')).toBe(
      'Appearance, Auto, matching this device, which is dark'
    );
    expect(button().getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(button());
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('option', { name: 'Light' }).textContent).toBe('Light');
    expect(screen.getByRole('option', { name: 'Dark' }).textContent).toBe('Dark');
    const auto = screen.getByRole('option', { name: /Auto, matching this device, which is dark/ });
    expect(auto.textContent).toBe('Auto');
    expect(auto.getAttribute('aria-selected')).toBe('true');
  });

  it('applies the appearance that is chosen, and can return to the device', () => {
    mockScheme(true);
    render(
      <div>
        <ThemeSwitch />
        <button type="button">Outside</button>
      </div>
    );
    fireEvent.click(button());
    fireEvent.click(screen.getByRole('option', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('fftd.theme')).toBe('light');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button().getAttribute('aria-label')).toBe('Appearance, Light');

    fireEvent.click(button());
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(button().getAttribute('aria-label')).toBe('Appearance, Dark');

    fireEvent.click(button());
    fireEvent.click(screen.getByRole('option', { name: /Auto/ }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('fftd.theme')).toBeNull();
    expect(button().getAttribute('aria-label')).toBe(
      'Appearance, Auto, matching this device, which is light'
    );
  });

  it('closes when focus leaves, and stays open while focus is inside', () => {
    mockScheme(false);
    render(
      <div>
        <ThemeSwitch />
        <button type="button">Outside</button>
      </div>
    );
    fireEvent.click(button());
    act(() => {
      screen.getByRole('option', { name: 'Dark' }).focus();
    });
    expect(screen.getByRole('listbox')).toBeTruthy();

    act(() => {
      screen.getByRole('button', { name: 'Outside' }).focus();
    });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and on a click outside, without choosing', () => {
    mockScheme(false);
    render(
      <div>
        <ThemeSwitch />
        <button type="button">Outside</button>
      </div>
    );
    fireEvent.click(button());
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);

    fireEvent.click(button());
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
