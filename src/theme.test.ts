// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { applyTheme, nextTheme, readTheme, watchSystemTheme, writeTheme } from './theme';

function metas() {
  document.head.innerHTML = `
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#faf4e3" />
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0b2533" />`;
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
    expect([light.content, dark.content]).toEqual(['#0b2533', '#0b2533']);
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect([light.content, dark.content]).toEqual(['#faf4e3', '#faf4e3']);
  });

  it('colours every theme-color for Auto, so a browser that ignores media still follows', () => {
    const [light, dark] = metas();
    window.matchMedia = ((query: string) => ({
      matches: query.includes('dark'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    applyTheme('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect([light.content, dark.content]).toEqual(['#0b2533', '#0b2533']);

    window.matchMedia = ((query: string) => ({
      matches: query.includes('light'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    applyTheme('system');
    expect([light.content, dark.content]).toEqual(['#faf4e3', '#faf4e3']);
  });

  it('updates the bar when the device scheme changes under Auto', () => {
    const [light] = metas();
    const held: { fire: (() => void) | null } = { fire: null };
    let prefersLight = false;
    window.matchMedia = ((query: string) => ({
      get matches() {
        return prefersLight && query.includes('light');
      },
      media: query,
      addEventListener(_type: string, cb: () => void) {
        held.fire = cb;
      },
      removeEventListener() {
        held.fire = null;
      },
    })) as unknown as typeof window.matchMedia;
    const stop = watchSystemTheme();
    expect(light.content).toBe('#0b2533');
    prefersLight = true;
    held.fire?.();
    expect(light.content).toBe('#faf4e3');
    writeTheme('dark');
    prefersLight = false;
    held.fire?.();
    expect(light.content).toBe('#0b2533');
    stop();
  });
});
