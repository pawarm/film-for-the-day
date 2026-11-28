import React, { useState } from 'react';
import { HOME_REGION_OPTIONS, type HomeRegion } from '../engine/region';
import { SharedCache } from '../engine/storage';
import { readTheme, THEME_OPTIONS, writeTheme, type ThemeChoice } from '../theme';

interface SettingsPanelProps {
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
}

/** The Settings tab: home country, light or dark, and saved film data. */
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ homeRegion, onHomeRegionChange }) => {
  const [cacheCleared, setCacheCleared] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>(readTheme);

  const chooseTheme = (choice: ThemeChoice) => {
    writeTheme(choice);
    setTheme(choice);
  };

  const clearCache = async () => {
    const cache = await SharedCache.load();
    await cache.clear();
    setCacheCleared(true);
  };

  return (
    <div className="page-sections">
      <section className="page-section">
        <h3 className="section-title">
          <label htmlFor="home-region">Home country</label>
        </h3>
        <p className="section-lede">
          Decides which national premiere counts, which holidays apply, and whether local titles
          show. US premieres count everywhere; other countries&apos; only at home, so World keeps
          world and US premieres. It starts from your browser&apos;s language.
        </p>
        <select
          id="home-region"
          className="input-control field-select"
          value={homeRegion}
          onChange={(e) => onHomeRegionChange(e.target.value as HomeRegion)}
        >
          {HOME_REGION_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </section>

      <section className="page-section">
        <h3 className="section-title">
          <label htmlFor="theme">Light or dark</label>
        </h3>
        <p className="section-lede">Follows this device unless you pick one.</p>
        <select
          id="theme"
          className="input-control field-select"
          value={theme}
          onChange={(e) => chooseTheme(e.target.value as ThemeChoice)}
        >
          {THEME_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </section>

      <section className="page-section">
        <h3 className="section-title">Saved film data</h3>
        <p className="section-lede">
          Facts fetched for your lists are kept in this browser, so rebuilding is quick. Clear them
          if something looks out of date; the next build fetches everything again.
        </p>
        <div className="add-row">
          <button className="btn" onClick={() => void clearCache()} disabled={cacheCleared}>
            {cacheCleared ? 'Cleared' : 'Clear saved data'}
          </button>
        </div>
      </section>
    </div>
  );
};
