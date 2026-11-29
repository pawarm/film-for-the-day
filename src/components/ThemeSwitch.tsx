import React, { useEffect, useId, useRef, useState } from 'react';
import { readTheme, THEME_OPTIONS, writeTheme, type ThemeChoice } from '../theme';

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

/** An icon in the top bar. The menu it opens names Light, Dark, and Auto. */
export const ThemeSwitch: React.FC = () => {
  const [theme, setTheme] = useState<ThemeChoice>(readTheme);
  const [scheme, setScheme] = useState<'light' | 'dark'>(systemScheme);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setScheme(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const choose = (choice: ThemeChoice) => {
    writeTheme(choice);
    setTheme(choice);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const options = () => [...rootRef.current!.querySelectorAll<HTMLElement>('[role="option"]')];
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const items = options();
    const index = items.indexOf(e.target as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (items.length === 0) return;
      const next = e.key === 'ArrowDown' ? index + 1 : index - 1;
      items[(next + items.length) % items.length]?.focus();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && index >= 0) {
      e.preventDefault();
      choose(items[index].dataset.theme as ThemeChoice);
    }
  };

  const current = theme === 'system' ? autoName(scheme) : labelFor(theme);

  return (
    <div className="theme-switch" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        className={`theme-switch-btn ${open ? 'is-active' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Appearance, ${current}`}
        onClick={() => setOpen((shown) => !shown)}
      >
        <Icon choice={theme} />
      </button>
      {open && (
        <ul id={listId} className="home-menu" role="listbox" aria-label="Appearance">
          {THEME_OPTIONS.map((opt) => {
            const selected = opt.id === theme;
            return (
              <li
                key={opt.id}
                role="option"
                data-theme={opt.id}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className={`home-option ${selected ? 'is-active' : ''}`}
                aria-label={opt.id === 'system' ? autoName(scheme) : opt.label}
                onClick={() => choose(opt.id)}
              >
                {opt.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
