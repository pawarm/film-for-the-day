import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileUp,
  Globe,
  KeyRound,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { parseContent } from '../engine/adapters';
import { buildDatasetInBrowser } from '../engine/build';
import { LABELS_VERSION } from '../engine/wikidata';
import { datasetForExport } from '../engine/dateEdits';
import {
  deleteStoredList,
  loadDateEdits,
  saveStoredList,
  SharedCache,
  StoredList,
} from '../engine/storage';
import {
  countHomePremieres,
  HOME_REGION_OPTIONS,
  regionLabel,
  type HomeRegion,
} from '../engine/region';
import { getTmdbApiKey, setTmdbApiKey } from '../engine/tmdb';
import type { BuildProgress } from '../engine/types';

/** A list built with older Wikidata fetching (before "mul" labels or series detection). */
function needsLabelRebuild(list: StoredList): boolean {
  if (list.isBuiltin || !list.dataset) return false;
  return (list.dataset.meta.labels_version ?? 0) < LABELS_VERSION;
}

interface ImportBuildPanelProps {
  lists: StoredList[];
  activeListName: string;
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
  onSelectList: (name: string) => void;
  onListsChanged: () => Promise<void>;
}

const IMDB_CONSOLE_SNIPPET = `(() => {
  const ids = new Set();
  const next = document.getElementById('__NEXT_DATA__');
  if (next) {
    const matches = next.textContent.match(/tt\\d{7,}/g) || [];
    matches.forEach(id => ids.add(id));
  }
  document.querySelectorAll('a[href*="/title/tt"]').forEach(a => {
    const m = a.href.match(/(tt\\d{7,})/);
    if (m) ids.add(m[1]);
  });
  const out = Array.from(ids).join('\\n');
  navigator.clipboard.writeText(out).then(() => {
    alert('Copied ' + ids.size + ' IMDb IDs to clipboard! Paste them into Film for the Day.');
  }).catch(() => {
    prompt('Copy these IMDb IDs:', out);
  });
})();`;

export const ImportBuildPanel: React.FC<ImportBuildPanelProps> = ({
  lists,
  activeListName,
  homeRegion,
  onHomeRegionChange,
  onSelectList,
  onListsChanged,
}) => {
  const [targetName, setTargetName] = useState('watchlist');
  const [rawInput, setRawInput] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tmdbKey, setTmdbKeyState] = useState<string>(() => getTmdbApiKey() || '');
  const [tmdbSaved, setTmdbSaved] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    setFileName(file.name);
    const text = await file.text();
    setRawInput(text);
    const base = file.name
      .replace(/\.(csv|txt|json)$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-');
    if (base && base !== 'dates' && base !== 'titles') {
      setTargetName(base);
    }
  };

  const handleImportAndBuild = async () => {
    const cleanName = targetName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-') || 'watchlist';
    if (!rawInput.trim()) {
      setErrorMsg('Please drop a file (IMDb CSV, Letterboxd CSV, dates.json) or paste tt… IDs first.');
      return;
    }
    setErrorMsg(null);

    let parsed;
    try {
      parsed = parseContent(rawInput, cleanName);
    } catch (err) {
      setErrorMsg(`Failed to parse input: ${String(err)}`);
      return;
    }

    if (parsed.titles.length === 0 && !parsed.prebuiltDataset) {
      setErrorMsg(
        'No titles recognized. Supported formats: IMDb CSV export, Letterboxd CSV export, plain text tt… IDs, or a pre-built dates.json file.'
      );
      return;
    }

    if (parsed.prebuiltDataset) {
      const dataset = {
        ...parsed.prebuiltDataset,
        meta: {
          ...parsed.prebuiltDataset.meta,
          list: cleanName,
          ...(parsed.skippedSeries > 0 ? { skipped_series: parsed.skippedSeries } : {}),
        },
      };
      await saveStoredList({
        name: cleanName,
        titles: parsed.titles,
        dataset,
        source: { kind: 'dates_json', file: fileName || 'pasted.json' },
        updatedAt: new Date().toISOString().slice(0, 10),
      });
      await onListsChanged();
      onSelectList(cleanName);
      setProgress({
        phase: 'done',
        message: `Imported pre-built dates.json into "${cleanName}" (${dataset.titles.length} titles).`,
        current: 1,
        total: 1,
      });
      return;
    }

    setIsBuilding(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const cache = await SharedCache.load();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(
        cleanName,
        parsed.titles,
        {
          cache,
          onProgress: (p) => setProgress(p),
          signal: controller.signal,
          skippedSeries: parsed.skippedSeries,
        }
      );

      await saveStoredList({
        name: cleanName,
        titles: resolvedTitles,
        dataset,
        source: {
          kind: parsed.kind,
          file: fileName || 'browser-import',
        },
        updatedAt: new Date().toISOString().slice(0, 10),
      });

      await onListsChanged();
      onSelectList(cleanName);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setErrorMsg('Build cancelled.');
      } else {
        setErrorMsg(`Build error: ${String(err)}`);
      }
    } finally {
      setIsBuilding(false);
      abortRef.current = null;
    }
  };

  const handleRebuildExisting = async (list: StoredList, force: boolean) => {
    setErrorMsg(null);
    setIsBuilding(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const cache = await SharedCache.load();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(
        list.name,
        list.titles,
        {
          force,
          cache,
          onProgress: (p) => setProgress(p),
          signal: controller.signal,
          skippedSeries: list.dataset?.meta.skipped_series,
        }
      );
      await saveStoredList({
        ...list,
        titles: resolvedTitles,
        dataset,
        updatedAt: new Date().toISOString().slice(0, 10),
      });
      await onListsChanged();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(`Rebuild failed: ${String(err)}`);
      }
    } finally {
      setIsBuilding(false);
      abortRef.current = null;
    }
  };

  const handleDownloadDatesJson = async (list: StoredList) => {
    if (!list.dataset) return;
    const edits = await loadDateEdits(list.name);
    const dataset = datasetForExport(list.dataset, edits);
    const json = JSON.stringify(dataset, null, 2) + '\n';
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${list.name}-dates.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTmdbKey = () => {
    setTmdbApiKey(tmdbKey);
    setTmdbSaved(true);
    setTimeout(() => setTmdbSaved(false), 2000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Saved Lists Manager */}
      <div className="panel-card">
        <h3>Your Film Lists (Stored in Browser IndexedDB)</h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
          Lists stay privately in your browser. You can export any built list as{' '}
          <code>dates.json</code> to back it up or commit it to your repository.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '0.85rem',
            marginTop: '1rem',
          }}
        >
          {lists.map((l) => {
            const cov = l.dataset?.meta?.coverage;
            const isActive = l.name === activeListName;
            return (
              <div
                key={l.name}
                style={{
                  background: 'var(--bg-card)',
                  border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius: '10px',
                  padding: '1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <strong style={{ fontSize: '1.02rem' }}>{l.name}</strong>
                    {isActive ? (
                      <span className="badge badge-score">Active</span>
                    ) : (
                      <button
                        className="btn btn-sm"
                        onClick={() => onSelectList(l.name)}
                      >
                        Switch
                      </button>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-muted)',
                      marginTop: '0.4rem',
                    }}
                  >
                    {l.dataset?.titles.length || l.titles.length} titles • Built{' '}
                    {l.updatedAt}
                  </div>
                  {cov && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.35rem',
                        marginTop: '0.6rem',
                      }}
                    >
                      <span className="badge">
                        Premieres: {cov.with_release_day}/{cov.titles}
                      </span>
                      {homeRegion !== 'WORLD' && (
                        <span className="badge">
                          {regionLabel(homeRegion)}:{' '}
                          {countHomePremieres(l.dataset?.titles || [], homeRegion)}
                        </span>
                      )}
                      <span className="badge">
                        People: {cov.with_person_day}/{cov.titles}
                      </span>
                      <span className="badge">
                        Story/Holiday: {cov.with_story_or_event}
                      </span>
                      {(l.dataset?.meta.skipped_series ?? 0) > 0 && (
                        <span className="badge" title="TV series, miniseries and episodes are left out">
                          Series left out: {l.dataset?.meta.skipped_series}
                        </span>
                      )}
                    </div>
                  )}
                  {needsLabelRebuild(l) && (
                    <p className="list-stale-note">
                      Built with older data: some titles may show in Polish or as tt… IDs, some
                      cast names as Q… IDs, and TV series may still be listed. Rebuild to fix
                      them.
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {l.dataset && (
                    <button
                      className="btn btn-sm"
                      onClick={() => void handleDownloadDatesJson(l)}
                      title="Download built dates.json"
                    >
                      <Download size={13} /> dates.json
                    </button>
                  )}
                  <button
                    className={`btn btn-sm ${needsLabelRebuild(l) ? 'btn-primary' : ''}`}
                    disabled={isBuilding}
                    onClick={() => handleRebuildExisting(l, false)}
                    title="Rebuild date set using cache + Wikidata"
                  >
                    <RefreshCw size={13} /> Rebuild
                  </button>
                  {!l.isBuiltin && (
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        await deleteStoredList(l.name);
                        await onListsChanged();
                        if (activeListName === l.name) {
                          onSelectList('sample');
                        }
                      }}
                      title="Delete list from browser"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Import & Build Form */}
      <div className="panel-grid">
        <div className="panel-card">
          <h3>Import & Build a List in Browser</h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 0 }}>
            Drop an <strong>IMDb CSV export</strong>, a <strong>Letterboxd CSV</strong> (
            <code>watchlist.csv</code> / <code>films.csv</code>), a list of{' '}
            <code>tt…</code> IDs, or a pre-built <code>dates.json</code>. Missing facts
            are fetched directly from Wikidata SPARQL in your browser.
          </p>

          <div style={{ marginBottom: '0.85rem' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
                marginBottom: '0.3rem',
              }}
            >
              List Name
            </label>
            <input
              type="text"
              className="input-control"
              style={{ width: '100%' }}
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder="watchlist"
            />
          </div>

          <div
            className={`dropzone ${isDragging ? 'dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
            <FileUp size={24} style={{ color: 'var(--accent)', marginBottom: '0.35rem' }} />
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
              {fileName ? `Loaded: ${fileName}` : 'Click or drop CSV / TXT / JSON file here'}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Supports IMDb CSV, Letterboxd CSV, plain tt… IDs, or pre-built dates.json
            </div>
          </div>

          <div style={{ marginTop: '0.85rem' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
                marginBottom: '0.3rem',
              }}
            >
              Or paste IMDb URLs / <code>tt…</code> IDs / CSV content directly:
            </label>
            <textarea
              className="input-control"
              style={{
                width: '100%',
                minHeight: '96px',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.78rem',
              }}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder={'tt0133093\ntt0034583\nhttps://www.imdb.com/title/tt6751668/'}
            />
          </div>

          {errorMsg && (
            <div
              style={{
                marginTop: '0.75rem',
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                background: 'var(--rose-soft)',
                color: 'var(--rose)',
                fontSize: '0.83rem',
              }}
            >
              {errorMsg}
            </div>
          )}

          {progress && (
            <div className="progress-box">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.82rem',
                }}
              >
                <span>{progress.message}</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>
                  {progress.total > 0
                    ? `${Math.round((progress.current / progress.total) * 100)}%`
                    : ''}
                </span>
              </div>
              <div className="progress-bar-track">
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${
                      progress.total > 0
                        ? Math.min(100, Math.round((progress.current / progress.total) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem' }}>
            <button
              className="btn btn-primary"
              disabled={isBuilding}
              onClick={() => void handleImportAndBuild()}
            >
              <Play size={15} />
              {isBuilding ? 'Building from Wikidata…' : 'Import & Build Date Set'}
            </button>
            {isBuilding && (
              <button
                className="btn"
                onClick={() => abortRef.current?.abort()}
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Right column: IMDb CORS Helper + Optional TMDB Key */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="panel-card">
            <h3>Quick IMDb Watchlist Extractor (No-CORS Helper)</h3>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Because browsers block cross-origin requests to <code>imdb.com</code>, you
              can either use IMDb&apos;s <strong>Export CSV</strong> button or run this
              one-liner in your browser DevTools Console while viewing any IMDb
              Watchlist or List tab to copy all <code>tt…</code> IDs immediately:
            </p>
            <pre
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '0.75rem',
                fontSize: '0.73rem',
                fontFamily: 'var(--font-mono)',
                overflowX: 'auto',
                margin: '0.5rem 0',
              }}
            >
              {IMDB_CONSOLE_SNIPPET}
            </pre>
            <button
              className="btn btn-sm"
              onClick={() => {
                void navigator.clipboard.writeText(IMDB_CONSOLE_SNIPPET);
                setCopiedSnippet(true);
                setTimeout(() => setCopiedSnippet(false), 2000);
              }}
            >
              {copiedSnippet ? <Check size={14} /> : <Copy size={14} />}
              {copiedSnippet ? 'Copied Snippet!' : 'Copy Extractor Snippet'}
            </button>
          </div>

          <div className="panel-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Globe size={17} style={{ color: 'var(--accent)' }} />
              Home region
            </h3>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Which national premiere ranks highest, which holidays count, and whether
              to show a local title. Stored in this browser. Existing lists only
              recorded Polish and US premieres — rebuild a list to pick up UK dates.
            </p>
            <select
              className="input-control"
              style={{ width: '100%' }}
              value={homeRegion}
              onChange={(e) => onHomeRegionChange(e.target.value as HomeRegion)}
              aria-label="Home region"
            >
              {HOME_REGION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="panel-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <KeyRound size={17} style={{ color: 'var(--accent)' }} />
              Optional TMDB API Key & Cache
            </h3>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Everything works with Wikidata alone. If you add a free TMDB v3 API key,
              the builder also queries TMDB for fallback release dates and credits.
              Stored only in your browser&apos;s <code>localStorage</code>.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="password"
                className="input-control"
                style={{ flex: 1 }}
                value={tmdbKey}
                onChange={(e) => setTmdbKeyState(e.target.value)}
                placeholder="Optional TMDB v3 API key…"
              />
              <button className="btn" onClick={handleSaveTmdbKey}>
                {tmdbSaved ? 'Saved!' : 'Save Key'}
              </button>
            </div>

            <div
              style={{
                marginTop: '1rem',
                paddingTop: '0.85rem',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '0.82rem',
              }}
            >
              <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Database size={14} /> Shared Wikidata Cache (IndexedDB)
              </span>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const c = await SharedCache.load();
                  await c.clear();
                  setProgress({
                    phase: 'done',
                    message: 'Cleared browser Wikidata/TMDB cache.',
                    current: 1,
                    total: 1,
                  });
                }}
              >
                Clear Cache
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
