// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

const button = () => screen.getByRole('button') as HTMLButtonElement;

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeSwitch', () => {
  it('names Auto for the device scheme and the setting a click will choose', () => {
    mockScheme(false);
    render(<ThemeSwitch />);
    expect(button().getAttribute('aria-label')).toBe(
      'Auto, matching this device, which is dark. Switch to Light.'
    );
  });

  it('steps to the next appearance and can return to the device', () => {
    mockScheme(true);
    render(<ThemeSwitch />);
    fireEvent.click(button());
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('fftd.theme')).toBe('light');
    expect(button().getAttribute('aria-label')).toBe('Light. Switch to Dark.');

    fireEvent.click(button());
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(button().getAttribute('aria-label')).toBe('Dark. Switch to Auto.');

    fireEvent.click(button());
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('fftd.theme')).toBeNull();
    expect(button().getAttribute('aria-label')).toBe(
      'Auto, matching this device, which is light. Switch to Light.'
    );
  });
});
