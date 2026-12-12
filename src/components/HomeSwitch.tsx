import React, { useEffect, useId, useRef, useState } from 'react';
import { HOME_REGION_OPTIONS, regionCode, regionLabel, type HomeRegion } from '../engine/region';
import { listenForMenuDismiss } from './menuDismiss';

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
  descriptionId?: string;
}

export const HomeSwitch: React.FC<HomeSwitchProps> = ({ homeRegion, onChange, descriptionId }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const name = regionLabel(homeRegion);

  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    if (!root) return;
    const stop = listenForMenuDismiss(root, () => setOpen(false));
    root.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    return stop;
  }, [open]);

  const choose = (region: HomeRegion) => {
    onChange(region);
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
        aria-describedby={descriptionId}
        title={HOME_HINTS[homeRegion]}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true" className="region-flag" data-region={homeRegion} />
        {regionCode(homeRegion)}
        <span className="home-chevron" aria-hidden="true" />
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
                onClick={() => choose(opt.id)}
              >
                <span aria-hidden="true" className="region-flag" data-region={opt.id} />
                <span>{opt.label}</span>
                <span className="home-check" aria-hidden="true" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
