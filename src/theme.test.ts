// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { applyTheme, nextTheme, readTheme, writeTheme } from './theme';

function metas() {
  document.head.innerHTML = `
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f7f5f0" />
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f1115" />`;
  return [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
}

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('theme', () => {
  it('follows the system until something else is chosen', () => {
    expect(readTheme()).toBe('system');
    writeTheme('light');
    expect(readTheme()).toBe('light');
    writeTheme('system');
    expect(readTheme()).toBe('system');
    expect(localStorage.getItem('fftd.theme')).toBeNull();
  });

  it('steps Light, then Dark, then Auto', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
    expect(nextTheme('system')).toBe('light');
  });

  it('marks the page and colours the browser bar for a fixed choice', () => {
    const [light, dark] = metas();
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect([light.content, dark.content]).toEqual(['#0f1115', '#0f1115']);
    applyTheme('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect([light.content, dark.content]).toEqual(['#f7f5f0', '#0f1115']);
  });
});
