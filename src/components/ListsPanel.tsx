import React, { useRef, useState } from 'react';
import { parseContent } from '../engine/adapters';
import { buildDatasetInBrowser } from '../engine/build';
import { MONTHS, parseIsoDateString } from '../engine/calendar';
import { datasetForExport } from '../engine/dateEdits';
import { countHomePremieres, regionLabel, type HomeRegion } from '../engine/region';
import {
  deleteStoredList,
  listDisplayName,
  loadDateEdits,
  saveStoredList,
  SharedCache,
  type StoredList,
} from '../engine/storage';
import type { BuildProgress } from '../engine/types';
import { LABELS_VERSION } from '../engine/labelsVersion';
import { getTmdbApiKey } from '../engine/tmdb';

/** A list built with older Wikidata fetching (before "mul" labels or series detection). */
function needsLabelRebuild(list: StoredList): boolean {
  if (list.isBuiltin || !list.dataset) return false;
  return (list.dataset.meta.labels_version ?? 0) < LABELS_VERSION;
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

/** "3 films", "1 film". */
function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "27 Nov 2026" from "2026-11-27"; anything else as it is. */
function builtOn(iso: string): string {
  try {
    const d = parseIsoDateString(iso);
    return `${d.day} ${MONTHS[d.month].slice(0, 3)} ${d.year}`;
  } catch {
    return iso;
  }
}

/** What a list holds, in a few short phrases. */
function listFacts(list: StoredList, homeRegion: HomeRegion): string[] {
  const cov = list.dataset?.meta.coverage;
  if (!cov) return [];
  const facts = [
    `${cov.with_release_day} with a premiere date`,
    `${cov.with_person_day} with cast or crew dates`,
    `${cov.with_story_or_event} with story or holiday days`,
  ];
  if (homeRegion !== 'WORLD') {
    const home = countHomePremieres(list.dataset?.titles || [], homeRegion);
    facts.splice(1, 0, `${home} with a premiere in ${regionLabel(homeRegion)}`);
  }
  const series = list.dataset?.meta.skipped_series ?? 0;
  if (series > 0) facts.push(`${series} TV series left out`);
  return facts;
}

const ProgressLine: React.FC<{ progress: BuildProgress }> = ({ progress }) => {
  const pct =
    progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 100;
  return (
    <div className="build-progress" role="status">
      <span>{progress.message}</span>
      <div className="build-progress-track">
        <div className="build-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

/** What a build left out, kept on screen until the person moves on. */
export interface BuildSummary {
  list: string;
  films: number;
  /** "line" for pasted text, "row" for a CSV export. */
  unit: 'line' | 'row';
  /** Lines or rows that held no film. */
  dropped: string[];
  /** Films named in the import that Wikidata (or TMDB) couldn't match to an IMDb ID. */
  unmatched: string[];
  /** TV series left out, whether the import or Wikidata said so. */
  series?: number;
}

/** How many entries a summary names before it says "and N more". */
const SUMMARY_SHOWN = 5;

const NamedItems: React.FC<{ items: string[] }> = ({ items }) => {
  const shown = items.slice(0, SUMMARY_SHOWN);
  const more = items.length - shown.length;
  return (
    <ul className="build-summary-items">
      {shown.map((item, i) => (
        <li key={`${i}-${item}`}>{item}</li>
      ))}
      {more > 0 && <li className="build-summary-more">and {more} more</li>}
    </ul>
  );
};

export const BuildSummaryNote: React.FC<{
  summary: BuildSummary;
  hasTmdbKey: boolean;
  onShowCard: () => void;
}> = ({ summary, hasTmdbKey, onShowCard }) => {
  const { list, films, unit, dropped, unmatched, series = 0 } = summary;
  return (
    <div className="build-summary" role="status">
      <p className="build-summary-head">
        {films > 0
          ? `Added ${count(films, 'film')} to “${list}”.`
          : `No films could be added to “${list}”.`}
      </p>
      {dropped.length > 0 && (
        <>
          <p>
            {dropped.length === 1
              ? `1 ${unit} has no IMDb ${unit === 'line' ? 'link or ID' : 'ID'}, so it was left out:`
              : `${count(dropped.length, unit)} have no IMDb ${
                  unit === 'line' ? 'link or ID' : 'ID'
                }, so they were left out:`}
          </p>
          <NamedItems items={dropped} />
        </>
      )}
      {series > 0 && (
        <p>
          {series === 1
            ? '1 TV series was left out. Only films can be added.'
            : `${series} TV series were left out. Only films can be added.`}
        </p>
      )}
      {unmatched.length > 0 && (
        <>
          <p>
            {unmatched.length === 1
              ? "1 film couldn't be found on Wikidata:"
              : `${count(unmatched.length, 'film')} couldn't be found on Wikidata:`}
          </p>
          <NamedItems items={unmatched} />
          <p className="build-summary-hint">
            {hasTmdbKey
              ? 'Check the title and year in your export, then build again.'
              : 'A free TMDB key under Settings may find them when you rebuild.'}
          </p>
        </>
      )}
      {films > 0 && (
        <button className="text-btn is-strong" onClick={onShowCard}>
          Use this list →
        </button>
      )}
    </div>
  );
};

interface ListsPanelProps {
  lists: StoredList[];
  activeListName: string;
  homeRegion: HomeRegion;
  onSelectList: (name: string) => void;
  onListsChanged: () => Promise<void>;
}

/** The Lists tab: add a list from an export or IDs, and manage the saved ones. */
export const ListsPanel: React.FC<ListsPanelProps> = ({
  lists,
  activeListName,
  homeRegion,
  onSelectList,
  onListsChanged,
}) => {
  const [targetName, setTargetName] = useState('watchlist');
  const [rawInput, setRawInput] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  /** The list being built: the new one from the form, or one being rebuilt. */
  const [busyList, setBusyList] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [summary, setSummary] = useState<BuildSummary | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isBuilding = busyList !== null;
  const addingNew = isBuilding && !lists.some((l) => l.name === busyList);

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
    const typedName = targetName.trim().replace(/\s+/g, ' ').slice(0, 80);
    const cleanName = typedName.toLowerCase().replace(/[^a-z0-9_-]/g, '-') || 'watchlist';
    /** Kept only when it says more than the key, e.g. "Oscar winners" for "oscar-winners". */
    const title = typedName && typedName !== cleanName ? typedName : undefined;
    if (!rawInput.trim()) {
      setErrorMsg('Drop a file or paste some IMDb links or IDs first.');
      return;
    }
    setErrorMsg(null);
    setSummary(null);

    let parsed;
    try {
      parsed = parseContent(rawInput, cleanName);
    } catch (err) {
      setErrorMsg(`Couldn't read that: ${String(err)}`);
      return;
    }

    if (parsed.titles.length === 0 && !parsed.prebuiltDataset) {
      setErrorMsg(
        parsed.skippedSeries > 0
          ? 'Everything in there is a TV series. Only films can be added.'
          : 'No films found. Use an IMDb or Letterboxd export, IMDb links or tt… IDs, or a dates.json backup.'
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
        ...(title ? { title } : {}),
        titles: parsed.titles,
        dataset,
        source: { kind: 'dates_json', file: fileName || 'pasted.json' },
        updatedAt: new Date().toISOString().slice(0, 10),
      });
      await onListsChanged();
      onSelectList(cleanName);
      return;
    }

    setBusyList(cleanName);
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const cache = await SharedCache.load();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(cleanName, parsed.titles, {
        cache,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
        skippedSeries: parsed.skippedSeries,
      });

      await saveStoredList({
        name: cleanName,
        ...(title ? { title } : {}),
        titles: resolvedTitles,
        dataset,
        source: {
          kind: parsed.kind,
          file: fileName || 'browser-import',
        },
        updatedAt: new Date().toISOString().slice(0, 10),
      });

      await onListsChanged();

      const unmatched = resolvedTitles
        .filter((t) => !t.id)
        .map((t) => (t.year ? `${t.title} (${t.year})` : t.title));
      const series = dataset.meta.skipped_series ?? 0;
      if (parsed.dropped.length === 0 && unmatched.length === 0 && series === 0) {
        onSelectList(cleanName);
      } else {
        // Something was left out: stay here and say what, rather than hide it behind the card.
        setSummary({
          list: title ?? cleanName,
          films: dataset.titles.length,
          unit: parsed.kind === 'text_ids' ? 'line' : 'row',
          dropped: parsed.dropped,
          unmatched,
          series,
        });
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setErrorMsg('Stopped. Nothing was saved.');
      } else {
        setErrorMsg(`Building the list failed: ${String(err)}`);
      }
    } finally {
      setBusyList(null);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleRebuild = async (list: StoredList) => {
    setErrorMsg(null);
    setBusyList(list.name);
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const cache = await SharedCache.load();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(list.name, list.titles, {
        cache,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
        skippedSeries: list.dataset?.meta.skipped_series,
      });
      await saveStoredList({
        ...list,
        titles: resolvedTitles,
        dataset,
        updatedAt: new Date().toISOString().slice(0, 10),
      });
      await onListsChanged();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(`Rebuilding “${listDisplayName(list)}” failed: ${String(err)}`);
      }
    } finally {
      setBusyList(null);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleDelete = async (list: StoredList) => {
    setConfirmingDelete(null);
    await deleteStoredList(list.name);
    await onListsChanged();
    if (activeListName === list.name) onSelectList('sample');
  };

  const handleDownload = async (list: StoredList) => {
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

  return (
    <div className="page-sections">
      <section className="page-section">
        <h3 className="section-title">Add your own list</h3>
        <p className="section-lede">
          Drop an export from IMDb or Letterboxd, or paste IMDb links. Dates are looked up on
          Wikidata, and the list stays in this browser. TV series are left out.
        </p>

        <div
          className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
          role="button"
          tabIndex={0}
          aria-label={fileName ? `Chosen file: ${fileName}. Choose another file` : 'Choose a file to import'}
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
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
          <span className="dropzone-main">
            {fileName ? fileName : 'Drop a file here, or choose one'}
          </span>
          <span className="dropzone-hint">IMDb or Letterboxd export (.csv) · dates.json backup</span>
        </div>

        <label className="field">
          <span className="field-label">Or paste IMDb links or IDs</span>
          <textarea
            className="input-control field-textarea"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={'https://www.imdb.com/title/tt0133093/\ntt0034583'}
          />
        </label>

        <div className="add-row">
          <label className="field field-name">
            <span className="field-label">Name</span>
            <input
              type="text"
              className="input-control"
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder="watchlist"
            />
          </label>
          <button
            className="btn btn-primary"
            disabled={isBuilding}
            onClick={() => void handleImportAndBuild()}
          >
            {addingNew ? 'Building…' : 'Build list'}
          </button>
          {addingNew && (
            <button className="text-btn" onClick={() => abortRef.current?.abort()}>
              Stop
            </button>
          )}
        </div>

        {addingNew && progress && <ProgressLine progress={progress} />}
        {summary && !isBuilding && (
          <BuildSummaryNote
            summary={summary}
            hasTmdbKey={Boolean(getTmdbApiKey())}
            onShowCard={() => onSelectList(summary.list)}
          />
        )}
        {errorMsg && (
          <p className="form-error" role="alert">
            {errorMsg}
          </p>
        )}

        <details className="howto">
          <summary>How do I get my IMDb list?</summary>
          <ol>
            <li>
              On IMDb, open your watchlist or a list, choose <strong>Export</strong>, and drop the
              CSV file above once IMDb has it ready.
            </li>
            <li>
              Or copy the IDs straight from the page: on the IMDb list, open the browser console
              (⌥⌘J in Chrome on a Mac, Ctrl+Shift+J on Windows), paste this code and press Enter.
              It copies every film&apos;s ID, ready to paste above.
            </li>
          </ol>
          <pre className="snippet">{IMDB_CONSOLE_SNIPPET}</pre>
          <button
            className="text-btn"
            onClick={() => {
              void navigator.clipboard.writeText(IMDB_CONSOLE_SNIPPET);
              setCopiedSnippet(true);
              setTimeout(() => setCopiedSnippet(false), 2000);
            }}
          >
            {copiedSnippet ? 'Copied' : 'Copy code'}
          </button>
        </details>
      </section>

      <section className="page-section">
        <h3 className="section-title">Your lists</h3>
        <ul className="list-rows">
          {lists.map((l) => {
            const isActive = l.name === activeListName;
            const stale = needsLabelRebuild(l);
            const rebuilding = busyList === l.name;
            const films = l.dataset?.titles.length ?? l.titles.length;
            return (
              <li key={l.name} className={`list-row ${isActive ? 'is-active' : ''}`}>
                <div className="list-row-head">
                  <span className="list-row-name">{listDisplayName(l)}</span>
                  {isActive ? (
                    <span className="list-row-state">In use</span>
                  ) : (
                    <button className="text-btn is-strong" onClick={() => onSelectList(l.name)}>
                      Use this list
                    </button>
                  )}
                </div>
                <p className="list-row-meta">
                  {count(films, 'film')} · {l.isBuiltin ? 'example list' : `built ${builtOn(l.updatedAt)}`}
                </p>
                {listFacts(l, homeRegion).length > 0 && (
                  <p className="list-row-facts">{listFacts(l, homeRegion).join(' · ')}</p>
                )}
                {stale && (
                  <p className="list-stale-note">
                    Built with older data, so some titles, names or casts may be wrong or missing,
                    and TV series may still be listed. Rebuild to fix them.
                  </p>
                )}
                {rebuilding && progress && <ProgressLine progress={progress} />}
                <div className="list-row-actions">
                  <button
                    className={`text-btn ${stale ? 'is-active' : ''}`}
                    disabled={isBuilding}
                    onClick={() => void handleRebuild(l)}
                  >
                    {rebuilding ? 'Rebuilding…' : 'Rebuild'}
                  </button>
                  {rebuilding && (
                    <button className="text-btn" onClick={() => abortRef.current?.abort()}>
                      Stop
                    </button>
                  )}
                  {l.dataset && (
                    <button className="text-btn" onClick={() => void handleDownload(l)}>
                      Download backup
                    </button>
                  )}
                  {!l.isBuiltin && confirmingDelete !== l.name && (
                    <button
                      className="text-btn is-danger"
                      disabled={isBuilding}
                      onClick={() => setConfirmingDelete(l.name)}
                    >
                      Delete
                    </button>
                  )}
                </div>
                {confirmingDelete === l.name && (
                  <div className="delete-confirm" role="alert">
                    <p>
                      Delete this list from this browser? Its hidden and added dates go with it,
                      and it can&apos;t be undone.
                    </p>
                    <div className="list-row-actions">
                      <button
                        className="text-btn is-danger is-strong"
                        onClick={() => void handleDelete(l)}
                      >
                        Yes, delete
                      </button>
                      <button className="text-btn" onClick={() => setConfirmingDelete(null)}>
                        Keep it
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="section-note">
          A backup is a <code>dates.json</code> file. Drop it above to restore the list here or on
          another device.
        </p>
      </section>
    </div>
  );
};
