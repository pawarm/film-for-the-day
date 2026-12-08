import { useEffect, useRef } from 'react';
import type { HomeRegion } from '../engine/region';
import { HomeSwitch } from './HomeSwitch';
import { ThemeSwitch } from './ThemeSwitch';

interface SettingsProps {
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
  canReset: boolean;
  onResetReveal: () => void;
}

export function Settings({
  homeRegion,
  onHomeRegionChange,
  canReset,
  onResetReveal,
}: SettingsProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);

  return (
    <main className="settings-page" aria-labelledby="settings-heading">
      <h1 id="settings-heading" className="view-title" ref={titleRef} tabIndex={-1}>
        Settings
      </h1>
      <section className="settings-row" aria-labelledby="region-heading">
        <div>
          <h2 id="region-heading">Language and region</h2>
          <p>Choose your home country for local film titles and recommendations.</p>
        </div>
        <HomeSwitch homeRegion={homeRegion} onChange={onHomeRegionChange} />
      </section>
      <section className="settings-row" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <ThemeSwitch />
      </section>
      <section className="settings-row" aria-labelledby="reveal-heading">
        <div>
          <h2 id="reveal-heading">Daily ticket</h2>
          <p>Seal today’s ticket again. Your watch history stays intact.</p>
        </div>
        <button type="button" className="btn" disabled={!canReset} onClick={onResetReveal}>
          Reset title reveal
        </button>
      </section>
    </main>
  );
}
