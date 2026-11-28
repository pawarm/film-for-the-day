import React, { useEffect, useId, useRef, useState } from 'react';
import {
  HOME_REGION_OPTIONS,
  regionCode,
  regionLabel,
  type HomeRegion,
} from '../engine/region';

/** What the current home changes, shown when the code in the bar is hovered. */
const HOME_HINTS: Record<HomeRegion, string> = {
  PL: 'Polish premieres, Polish holidays, and local titles',
  US: 'US premieres and US holidays',
  GB: 'UK premieres and UK holidays',
  WORLD: 'World and US premieres',
};

interface HomeSwitchProps {
  homeRegion: HomeRegion;
  onChange: (region: HomeRegion) => void;
}

/**
 * Home country in the top bar. The bar and its menu show a code. The name is
 * there for someone who can't see the code, and on hover.
 */
export const HomeSwitch: React.FC<HomeSwitchProps> = ({ homeRegion, onChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const name = regionLabel(homeRegion);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const choose = (region: HomeRegion) => {
    onChange(region);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const options = () => [
      ...rootRef.current!.querySelectorAll<HTMLElement>('[role="option"]'),
    ];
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
      choose(items[index].dataset.region as HomeRegion);
    }
  };

  return (
    <div className="home-switch" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        className={`text-btn ${open ? 'is-active' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Home country, ${name}`}
        title={HOME_HINTS[homeRegion]}
        onClick={() => setOpen((current) => !current)}
      >
        {regionCode(homeRegion)}
      </button>
      {open && (
        <ul id={listId} className="home-menu" role="listbox" aria-label="Home country">
          {HOME_REGION_OPTIONS.map((opt) => {
            const selected = opt.id === homeRegion;
            return (
              <li
                key={opt.id}
                role="option"
                data-region={opt.id}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className={`home-option ${selected ? 'is-active' : ''}`}
                aria-label={opt.label}
                title={opt.label}
                onClick={() => choose(opt.id)}
              >
                {opt.code}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
