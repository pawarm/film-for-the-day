import { readPref, writePref } from './prefs';

/** Light or dark: the system's choice, or one picked by hand. */
export type ThemeChoice = 'system' | 'light' | 'dark';

/** One step on the appearance button: Light, then Dark, then Auto. */
export const THEME_OPTIONS: Array<{ id: ThemeChoice; label: string }> = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Auto' },
];

export function nextTheme(choice: ThemeChoice): ThemeChoice {
  const i = THEME_OPTIONS.findIndex((opt) => opt.id === choice);
  return THEME_OPTIONS[(i + 1) % THEME_OPTIONS.length].id;
}

/**
 * The browser bar's colour for each theme: the page background.
 * The manifest can store only one colour, so it keeps the light splash.
 * This meta is what the installed bar follows, and it changes with the theme.
 */
export const THEME_COLORS = { light: '#f7f5f0', dark: '#0f1115' } as const;

function systemIsLight(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches;
  } catch {
    return false;
  }
}

/** The scheme actually on the page: a fixed choice, or the device when set to Auto. */
export function resolvedScheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice === 'light' || choice === 'dark') return choice;
  return systemIsLight() ? 'light' : 'dark';
}

export function readTheme(): ThemeChoice {
  const v = readPref('theme');
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** Applies a choice to the page: `data-theme` on <html>, and the browser bar's colour. */
export function applyTheme(choice: ThemeChoice, doc: Document = document): void {
  const root = doc.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  // Both metas get the colour on screen. A browser that ignores the media
  // attribute then still paints the bar for this theme, not always the light one.
  const color = THEME_COLORS[resolvedScheme(choice)];
  doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.content = color;
  });
}

/** Keep the bar in step with the device while Auto is chosen. */
export function watchSystemTheme(): () => void {
  applyTheme(readTheme());
  if (typeof window.matchMedia !== 'function') return () => {};
  let mq: MediaQueryList;
  try {
    mq = window.matchMedia('(prefers-color-scheme: light)');
  } catch {
    return () => {};
  }
  const onChange = () => {
    if (readTheme() === 'system') applyTheme('system');
  };
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export function writeTheme(choice: ThemeChoice): void {
  writePref('theme', choice === 'system' ? null : choice);
  applyTheme(choice);
}
