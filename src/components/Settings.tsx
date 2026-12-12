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
          <h2 id="region-heading">Home country</h2>
          <p id="region-description">
            Changes which films appear in the built-in collection and which holidays and premieres
            shape the daily pick. Choose Poland to see Polish film titles where available.
          </p>
        </div>
        <HomeSwitch
          homeRegion={homeRegion}
          onChange={onHomeRegionChange}
          descriptionId="region-description"
        />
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
      <section className="settings-row" aria-labelledby="about-heading">
        <div>
          <h2 id="about-heading">About</h2>
          <p>
            Large language models helped write the code and documentation. The app picks films using
            calendar and scheduling rules in your browser.
          </p>
          <p>
            Film metadata comes mainly from Wikidata, with curated additions and corrections. The
            built-in collection draws on IMDb, Letterboxd, and Filmweb rankings and includes films
            chosen for particular dates. Film dates and credits may be incomplete or inaccurate.
          </p>
        </div>
      </section>
    </main>
  );
}
