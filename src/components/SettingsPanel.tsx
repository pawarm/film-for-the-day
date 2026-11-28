import React, { useState } from 'react';
import { HOME_REGION_OPTIONS, type HomeRegion } from '../engine/region';
import { SharedCache } from '../engine/storage';
import { getTmdbApiKey, setTmdbApiKey } from '../engine/tmdb';

interface SettingsPanelProps {
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
}

/** The Settings tab: home country, the optional TMDB key, and saved film data. */
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ homeRegion, onHomeRegionChange }) => {
  const [tmdbKey, setTmdbKey] = useState(() => getTmdbApiKey() || '');
  const [tmdbSaved, setTmdbSaved] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);

  const saveTmdbKey = (e: React.FormEvent) => {
    e.preventDefault();
    setTmdbApiKey(tmdbKey);
    setTmdbSaved(true);
    setTimeout(() => setTmdbSaved(false), 2000);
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
          <label htmlFor="tmdb-key">TMDB key</label>
          <span className="section-title-note">optional</span>
        </h3>
        <p className="section-lede">
          Everything works with Wikidata alone. A free key from The Movie Database fills in
          release dates and credits Wikidata is missing, the next time you build a list. Saved in
          this browser only.
        </p>
        <form className="add-row" onSubmit={saveTmdbKey}>
          <input
            id="tmdb-key"
            type="password"
            autoComplete="off"
            className="input-control field-grow"
            value={tmdbKey}
            onChange={(e) => setTmdbKey(e.target.value)}
            placeholder="TMDB v3 API key"
          />
          <button className="btn" type="submit">
            {tmdbSaved ? 'Saved' : 'Save'}
          </button>
        </form>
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
