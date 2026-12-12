import { useEffect, useRef } from 'react';
import type { HomeRegion } from '../engine/region';
import { HomeSwitch } from './HomeSwitch';
import { ThemeSwitch } from './ThemeSwitch';

const docsBranch = import.meta.env.MODE === 'production' ? 'main' : 'development';
const collectionNotes = `https://github.com/pawarm/film-for-the-day/blob/${docsBranch}/docs/collection.md#ai-use-and-data-sources`;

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
            <a className="card-link" href={collectionNotes} target="_blank" rel="noreferrer">
              AI use and data sources
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
