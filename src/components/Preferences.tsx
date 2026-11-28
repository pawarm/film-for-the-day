import React from 'react';
import { HOME_REGION_OPTIONS, type HomeRegion } from '../engine/region';

interface PreferencesProps {
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
}

/** Home country, at the foot of the list tab. Appearance lives in the top bar. */
export const Preferences: React.FC<PreferencesProps> = ({ homeRegion, onHomeRegionChange }) => {
  return (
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
  );
};
