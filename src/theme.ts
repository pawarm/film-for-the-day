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

/** The browser bar's colour for each theme: the page background. */
const THEME_COLORS = { light: '#f7f5f0', dark: '#0f1115' } as const;

export function readTheme(): ThemeChoice {
  const v = readPref('theme');
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** Applies a choice to the page: `data-theme` on <html>, and the browser bar's colour. */
export function applyTheme(choice: ThemeChoice, doc: Document = document): void {
  const root = doc.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  // index.html has one theme-color per system scheme; a fixed choice sets both.
  doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const scheme = (meta.getAttribute('media') ?? '').includes('light') ? 'light' : 'dark';
    meta.content = THEME_COLORS[choice === 'system' ? scheme : choice];
  });
}

export function writeTheme(choice: ThemeChoice): void {
  writePref('theme', choice === 'system' ? null : choice);
  applyTheme(choice);
}
