import React, { useEffect, useState } from 'react';
import { nextTheme, readTheme, THEME_OPTIONS, writeTheme, type ThemeChoice } from '../theme';

function systemScheme(): 'light' | 'dark' {
  if (typeof window.matchMedia !== 'function') return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** What Auto means right now, for someone who can't see which scheme is on. */
function autoName(scheme: 'light' | 'dark'): string {
  return `Auto, matching this device, which is ${scheme}`;
}

function labelFor(choice: ThemeChoice): string {
  return THEME_OPTIONS.find((opt) => opt.id === choice)?.label ?? 'Auto';
}

function Icon({ choice }: { choice: ThemeChoice }) {
  if (choice === 'light') {
    return (
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <circle cx="8" cy="8" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.25" />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          d="M8 1.6v1.7M8 12.7v1.7M1.6 8h1.7M12.7 8h1.7M3.4 3.4l1.2 1.2M11.4 11.4l1.2 1.2M3.4 12.6l1.2-1.2M11.4 4.6l1.2-1.2"
        />
      </svg>
    );
  }
  if (choice === 'dark') {
    return (
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
          d="M10 2.4a5.1 5.1 0 1 0 3.7 8.7A4.3 4.3 0 1 1 10 2.4z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <path d="M8 2.8a5.2 5.2 0 0 0 0 10.4z" fill="currentColor" />
    </svg>
  );
}

/** One icon at the side of the top bar. Each click steps Light, Dark, Auto. */
export const ThemeSwitch: React.FC = () => {
  const [theme, setTheme] = useState<ThemeChoice>(readTheme);
  const [scheme, setScheme] = useState<'light' | 'dark'>(systemScheme);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setScheme(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const choose = (choice: ThemeChoice) => {
    writeTheme(choice);
    setTheme(choice);
  };

  const next = nextTheme(theme);
  const currentName = theme === 'system' ? autoName(scheme) : labelFor(theme);
  const name = `${currentName}. Switch to ${labelFor(next)}.`;

  return (
    <button type="button" className="theme-switch" aria-label={name} title={name} onClick={() => choose(next)}>
      <Icon choice={theme} />
    </button>
  );
};
