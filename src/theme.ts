/** Light or dark: the system's choice, or one picked in Settings. */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_KEY = 'fftd.theme';

export const THEME_OPTIONS: Array<{ id: ThemeChoice; label: string }> = [
  { id: 'system', label: 'Same as this device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

/** The browser bar's colour for each theme: the page background. */
const THEME_COLORS = { light: '#f7f5f0', dark: '#0f1115' } as const;

export function readTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    // private mode
  }
  return 'system';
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
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // the choice lasts for this visit only
  }
  applyTheme(choice);
}
