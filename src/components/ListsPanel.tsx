import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isDatesBackup, parseContent, suggestedImportName } from '../engine/adapters';
import { buildDatasetInBrowser } from '../engine/build';
import { MONTHS, parseIsoDateString } from '../engine/calendar';
import { datasetForExport } from '../engine/dateEdits';
import { countHomePremieres, regionLabel, type HomeRegion } from '../engine/region';
import {
  clearYourList,
  COLLECTION_NAME,
  DEFAULT_LIST_KEY,
  DEFAULT_LIST_NAME,
  ListChangedError,
  listDisplayName,
  loadDateEdits,
  normalizeListTitle,
  readYourListRevision,
  SAMPLE_LIST_NAME,
  saveYourList,
  SharedCache,
  withListTitle,
  type StoredList,
} from '../engine/storage';
import type { BuildProgress } from '../engine/types';
import { WikidataRequestError } from '../engine/wikidata';

/** Move focus to the control that replaced the one just used, and show the ring. */
function focusControl(el: HTMLElement | null | undefined) {
  // The DOM types in use here omit focusVisible, which is what shows the ring.
  el?.focus({ focusVisible: true } as FocusOptions);
}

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

/**
 * Name offered for the import. A list you already have keeps the name on it.
 * The sample has none yet, so the field starts at "Watchlist".
 */
function importNameFor(list: StoredList): string {
  return list.isBuiltin ? DEFAULT_LIST_NAME : listDisplayName(list);
}

/** A file chosen for import. Its text stays out of the paste box. */
interface ChosenFile {
  name: string;
  text: string;
  /** dates.json backup: the dates are already in the file. */
  backup: boolean;
}

/**
 * What the button will import. Typed text wins when the paste box has any,
 * because that is the text on screen; clearing it falls back to the file.
 * The two are never joined into one import.
 */
function importSource(
  pasted: string,
  chosen: ChosenFile | null
): { raw: string; file: string | null } {
  if (pasted.trim()) return { raw: pasted, file: null };
  if (chosen) return { raw: chosen.text, file: chosen.name };
  return { raw: '', file: null };
}

/** Text of a chosen file. Blob#text is missing on some File implementations. */
function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsText(file);
  });
}

/** What a list holds, in a few short phrases. A count of zero is left out. */
function listFacts(list: StoredList, homeRegion: HomeRegion): string[] {
  const cov = list.dataset?.meta.coverage;
  if (!cov) return [];
  const facts: string[] = [];
  if (cov.with_release_day > 0) facts.push(`${cov.with_release_day} with a premiere date`);
  if (homeRegion !== 'WORLD') {
    const home = countHomePremieres(list.dataset?.titles || [], homeRegion);
    if (home > 0) facts.push(`${home} with a premiere in ${regionLabel(homeRegion)}`);
  }
  if (cov.with_person_day > 0) facts.push(`${cov.with_person_day} with cast or crew dates`);
  if (cov.with_story_or_event > 0) {
    facts.push(`${cov.with_story_or_event} with story or holiday days`);
  }
  const series = list.dataset?.meta.skipped_series ?? 0;
  if (series > 0) facts.push(`${series} TV series left out`);
  return facts;
}

const ProgressLine: React.FC<{ progress: BuildProgress; retrying: boolean }> = ({
  progress,
  retrying,
}) => {
  const pct =
    progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 100;
  return (
    <div className="build-progress" role="status">
      <span>{retrying ? 'Retrying the Wikidata request…' : progress.message}</span>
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
  /** Films named in the import that Wikidata couldn't match to an IMDb ID. */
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
  onShowCard: () => void;
}> = ({ summary, onShowCard }) => {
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
            Check the title and year in your export, then build again.
          </p>
        </>
      )}
      {films > 0 && (
        <button className="text-btn is-strong" onClick={onShowCard}>
          Show the card →
        </button>
      )}
    </div>
  );
};

interface ListsPanelProps {
  /** Your list, or the sample until you build one. */
  list: StoredList;
  homeRegion: HomeRegion;
  includeSample: boolean;
  onIncludeSampleChange: (enabled: boolean) => void;
  onShowCard: () => void;
  /** A new list was saved. Open the card when there is no import summary to show. */
  onListBuilt: (showCard: boolean) => Promise<void>;
  /** The list was rebuilt or cleared. */
  onListChanged: () => Promise<void>;
}

/**
 * The list tab: build your list from an export or IDs, or manage the one you
 * have. A browser holds one list: a new one replaces it, and removing it brings
 * the sample back.
 */
export const ListsPanel: React.FC<ListsPanelProps> = ({
  list,
  homeRegion,
  includeSample,
  onIncludeSampleChange,
  onShowCard,
  onListBuilt,
  onListChanged,
}) => {
  const defaultImportName = importNameFor(list);
  const [targetName, setTargetName] = useState(defaultImportName);
  const [pasted, setPasted] = useState('');
  const [chosen, setChosen] = useState<ChosenFile | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [busy, setBusy] = useState<'reading' | 'new' | 'rebuild' | 'saving' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedBuild, setFailedBuild] = useState<{
    kind: 'new' | 'rebuild';
    message: string;
  } | null>(null);
  const [showReplace, setShowReplace] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [summary, setSummary] = useState<BuildSummary | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileTicket = useRef(0);
  const addHeadingRef = useRef<HTMLHeadingElement>(null);
  /**
   * After a list is removed, the section that held it is gone. Focus moves to
   * the heading that takes its place, so the keyboard does not fall back to the page.
   * Opening on the sample does not count: nothing was just removed.
   */
  const hadYourList = useRef(!list.isBuiltin);
  /**
   * Set once the person types a name, or a chosen file supplies one, so a list
   * that finishes loading does not replace it.
   */
  const nameLocked = useRef(false);
  /** Set only when the person types. A file may still replace its own earlier suggestion. */
  const nameTyped = useRef(false);
  const targetNameRef = useRef(targetName);
  const isBuilding = busy !== null;
  const addingNew = busy === 'new';
  const yours = list.isBuiltin ? null : list;
  const pastedText = pasted.trim();
  const restoring = pastedText.length === 0 && chosen?.backup === true;

  useLayoutEffect(() => {
    const hasYourList = !list.isBuiltin;
    if (hadYourList.current && !hasYourList) focusControl(addHeadingRef.current);
    hadYourList.current = hasYourList;
  }, [list.isBuiltin]);

  // IndexedDB may still be loading the list when this opens. Follow that list's
  // name until the person types one, or a chosen file supplies one.
  useEffect(() => {
    if (nameLocked.current) return;
    targetNameRef.current = defaultImportName;
    setTargetName(defaultImportName);
  }, [defaultImportName]);

  const handleFile = async (file: File) => {
    if (writing.current) return;
    const ticket = ++fileTicket.current;
    setBusy('reading');
    let text: string;
    try {
      text = await readFileText(file);
    } catch {
      if (ticket !== fileTicket.current) return;
      setErrorMsg('Couldn’t read this file. Choose it again or paste your list.');
      return;
    } finally {
      if (ticket === fileTicket.current) setBusy(null);
    }
    if (ticket !== fileTicket.current) return;
    setErrorMsg(null);
    if (failedBuild?.kind === 'new') setFailedBuild(null);
    setChosen({ name: file.name, text, backup: isDatesBackup(text) });
    // A name typed by hand stays. The file fills Name only while the field is
    // empty, still the default, or still a suggestion from an earlier file.
    const suggestion = suggestedImportName(file.name, text);
    const keepTyped = nameTyped.current && targetNameRef.current.trim() !== '';
    if (!keepTyped && suggestion) {
      nameTyped.current = false;
      nameLocked.current = true;
      targetNameRef.current = suggestion;
      setTargetName(suggestion);
    }
  };

  /** A saved import is finished. The summary stays. A failed build never gets here. */
  const clearImportDraft = () => {
    setPasted('');
    setChosen(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    nameLocked.current = false;
    nameTyped.current = false;
  };

  const handleImportAndBuild = async () => {
    if (isBuilding || writing.current) return;
    const typedName = normalizeListTitle(targetName);
    const keyed = typedName.toLowerCase().replace(/[^a-z0-9_-]/g, '-') || DEFAULT_LIST_KEY;
    // The sample's key stays the sample's, so a link to it never means yours.
    const cleanName = keyed === SAMPLE_LIST_NAME ? `my-${keyed}` : keyed;
    /** Kept only when it says more than the key, e.g. "Oscar winners" for "oscar-winners". */
    const title = typedName && typedName !== cleanName ? typedName : undefined;
    const { raw, file: sourceFile } = importSource(pasted, chosen);
    setFailedBuild(null);
    if (!raw.trim()) {
      setErrorMsg('Drop a file or paste some IMDb links or IDs first.');
      return;
    }
    setErrorMsg(null);
    setSummary(null);

    let parsed;
    try {
      parsed = parseContent(raw, cleanName);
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

    setShowReplace(true);
    writing.current = true;
    setBusy('new');
    setProgress(null);
    const controller = parsed.prebuiltDataset ? null : new AbortController();
    abortRef.current = controller;

    try {
      if (parsed.prebuiltDataset) {
        const meta = {
          ...parsed.prebuiltDataset.meta,
          list: cleanName,
          ...(parsed.skippedSeries > 0 ? { skipped_series: parsed.skippedSeries } : {}),
        };
        // Keep the backup's stored name aligned with the name in the field.
        if (title) meta.title = title;
        else delete meta.title;
        const dataset = { ...parsed.prebuiltDataset, meta };
        await saveYourList({
          name: cleanName,
          ...(title ? { title } : {}),
          titles: parsed.titles,
          dataset,
          source: { kind: 'dates_json', file: sourceFile || 'pasted.json' },
          updatedAt: new Date().toISOString().slice(0, 10),
        });
        clearImportDraft();
        setShowReplace(false);
        await onListBuilt(true);
        return;
      }

      const revision = await readYourListRevision();
      const cache = await SharedCache.load();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(cleanName, parsed.titles, {
        cache,
        onProgress: setProgress,
        onRetrying: setRetrying,
        signal: controller?.signal,
        skippedSeries: parsed.skippedSeries,
      });

      controller?.signal.throwIfAborted();
      abortRef.current = null;
      setBusy('saving');
      await saveYourList(
        {
          name: cleanName,
          ...(title ? { title } : {}),
          titles: resolvedTitles,
          dataset,
          source: {
            kind: parsed.kind,
            file: sourceFile || 'browser-import',
          },
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        revision
      );

      const unmatched = resolvedTitles
        .filter((t) => !t.id)
        .map((t) => (t.year ? `${t.title} (${t.year})` : t.title));
      const series = dataset.meta.skipped_series ?? 0;
      const hasOmissions = parsed.dropped.length > 0 || unmatched.length > 0 || series > 0;
      clearImportDraft();
      if (!hasOmissions) setShowReplace(false);
      await onListBuilt(!hasOmissions);
      if (hasOmissions) {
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
        setFailedBuild({
          kind: 'new',
          message:
            err instanceof ListChangedError
              ? 'Your list changed in another tab. The newer list is safe. Review it before trying again.'
              : err instanceof WikidataRequestError
                ? 'Couldn’t reach Wikidata. Your current list is safe. You can try again with the same import.'
                : 'Couldn’t save the list. Try again with the same import.',
        });
        if (err instanceof ListChangedError) await onListChanged();
      }
    } finally {
      writing.current = false;
      setBusy(null);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleRebuild = async (list: StoredList) => {
    if (isBuilding || writing.current) return;
    writing.current = true;
    setFailedBuild(null);
    setBusy('rebuild');
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const revision = await readYourListRevision();
      // Rebuilding fetches everything again, so a fix on Wikidata shows up.
      const cache = await SharedCache.load();
      await cache.clear();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(list.name, list.titles, {
        cache,
        onProgress: setProgress,
        onRetrying: setRetrying,
        signal: controller.signal,
        skippedSeries: list.dataset?.meta.skipped_series,
      });
      controller.signal.throwIfAborted();
      abortRef.current = null;
      setBusy('saving');
      await saveYourList(
        {
          ...list,
          titles: resolvedTitles,
          dataset,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        revision
      );
      await onListChanged();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setFailedBuild({
          kind: 'rebuild',
          message:
            err instanceof ListChangedError
              ? 'Your list changed in another tab. The newer list is safe. Review it before rebuilding.'
              : err instanceof WikidataRequestError
                ? 'Couldn’t reach Wikidata. Your current list is safe. Try rebuilding again.'
                : 'Couldn’t update the list. Try rebuilding again.',
        });
        if (err instanceof ListChangedError) await onListChanged();
      }
    } finally {
      writing.current = false;
      setBusy(null);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleRename = async (next: StoredList) => {
    if (isBuilding || writing.current) return;
    writing.current = true;
    try {
      await saveYourList(next);
      await onListChanged();
    } finally {
      writing.current = false;
    }
  };

  const handleRemove = async () => {
    if (isBuilding || writing.current) return;
    writing.current = true;
    setConfirmingRemove(false);
    setFailedBuild(null);
    setErrorMsg(null);
    setSummary(null);
    setShowReplace(false);
    try {
      await clearYourList();
      await onListChanged();
    } finally {
      writing.current = false;
    }
  };

  const handleDownload = async (list: StoredList) => {
    if (!list.dataset) return;
    const edits = await loadDateEdits(list.name);
    const dataset = datasetForExport(list.dataset, edits, listDisplayName(list));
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
      {yours && (
        <YourListSection
          list={yours}
          homeRegion={homeRegion}
          isBuilding={isBuilding}
          rebuilding={busy === 'rebuild'}
          progress={busy === 'rebuild' ? progress : null}
          retrying={retrying}
          confirmingRemove={confirmingRemove}
          rebuildError={failedBuild?.kind === 'rebuild' ? failedBuild.message : null}
          onRebuild={() => void handleRebuild(yours)}
          onStop={() => abortRef.current?.abort()}
          onDownload={() => void handleDownload(yours)}
          onRename={(next) => void handleRename(next)}
          onAskRemove={() => setConfirmingRemove(true)}
          onKeep={() => setConfirmingRemove(false)}
          onRemove={() => void handleRemove()}
        />
      )}
      {yours && (
        <section className="page-section">
          <h3 className="section-title">Recommendations</h3>
          <label className="recommendation-setting">
            <input
              type="checkbox"
              checked={includeSample}
              onChange={(e) => onIncludeSampleChange(e.target.checked)}
              aria-describedby="recommendation-setting-hint"
            />
            Include the {COLLECTION_NAME}
          </label>
          <p id="recommendation-setting-hint" className="section-note">
            On days without a match from your list, show a film from the {COLLECTION_NAME}. Turn
            this off to get recommendations only from your list.
          </p>
        </section>
      )}
      {yours && (
        <button
          type="button"
          className="text-btn replace-list-toggle"
          aria-expanded={showReplace}
          aria-controls="list-import"
          disabled={isBuilding}
          onClick={() => setShowReplace(!showReplace)}
        >
          {showReplace ? 'Hide replacement form' : 'Replace list…'}
        </button>
      )}
      <section id="list-import" className="page-section" hidden={!!yours && !showReplace}>
        <h2 ref={addHeadingRef} className="section-title" tabIndex={yours ? undefined : -1}>
          {yours ? 'Replace your list' : 'Add your list'}
        </h2>
        <p className="section-lede">
          Your list stays in this browser.
          {yours && (
            <> The new list takes the place of “{listDisplayName(yours)}” and its hidden dates.</>
          )}
        </p>

        <details className="import-help">
          <summary>Supported files and export instructions</summary>
          <p>
            On IMDb, choose Export on your watchlist or list. You can also use a Letterboxd CSV, a
            file of IMDb IDs, or a dates.json backup. New lists look up dates on Wikidata and skip
            TV series.
          </p>
        </details>

        <div
          className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
          role="button"
          tabIndex={0}
          aria-label={
            chosen ? `Chosen file: ${chosen.name}. Choose another file` : 'Choose a file to import'
          }
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (isBuilding) return;
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          aria-disabled={isBuilding}
          onClick={() => {
            if (!isBuilding) fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (!isBuilding && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            disabled={isBuilding}
            accept=".csv,.txt,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
          <span className="dropzone-main">{chosen ? chosen.name : 'Choose a file'}</span>
          <span className="dropzone-hint">
            IMDb or Letterboxd export (.csv) · dates.json backup
          </span>
        </div>

        <label className="field">
          <span className="field-label">Or paste IMDb links or IDs</span>
          <textarea
            className="input-control field-textarea"
            disabled={isBuilding}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={'https://www.imdb.com/title/tt0133093/\ntt0034583'}
            aria-describedby={pastedText && chosen ? 'import-source-note' : undefined}
          />
        </label>
        {pastedText && chosen && (
          <p id="import-source-note" className="field-note" role="status">
            The pasted text will be used. Clear it to use {chosen.name}.
          </p>
        )}

        <div className="add-row">
          <label className="field field-name">
            <span className="field-label">Name</span>
            <input
              type="text"
              className="input-control"
              disabled={isBuilding}
              value={targetName}
              onChange={(e) => {
                nameLocked.current = true;
                nameTyped.current = true;
                targetNameRef.current = e.target.value;
                setTargetName(e.target.value);
              }}
              placeholder={DEFAULT_LIST_NAME}
            />
          </label>
          <button
            className="btn btn-primary"
            disabled={isBuilding || (!chosen && !pastedText)}
            onClick={() => void handleImportAndBuild()}
          >
            {addingNew
              ? 'Building…'
              : busy === 'saving'
                ? 'Saving…'
                : failedBuild?.kind === 'new'
                  ? 'Try again'
                  : restoring
                    ? 'Restore backup'
                    : 'Build list'}
          </button>
          {addingNew && abortRef.current && (
            <button className="text-btn" onClick={() => abortRef.current?.abort()}>
              Stop
            </button>
          )}
        </div>

        {addingNew && progress && <ProgressLine progress={progress} retrying={retrying} />}
        {summary && !isBuilding && <BuildSummaryNote summary={summary} onShowCard={onShowCard} />}
        {(errorMsg || failedBuild?.kind === 'new') && (
          <p className="form-error" role="alert">
            {errorMsg ?? failedBuild?.message}
          </p>
        )}
      </section>
    </div>
  );
};

const YourListSection: React.FC<{
  list: StoredList;
  homeRegion: HomeRegion;
  isBuilding: boolean;
  rebuilding: boolean;
  progress: BuildProgress | null;
  retrying: boolean;
  confirmingRemove: boolean;
  rebuildError: string | null;
  onRebuild: () => void;
  onStop: () => void;
  onDownload: () => void;
  onRename: (next: StoredList) => void;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
}> = ({
  list,
  homeRegion,
  isBuilding,
  rebuilding,
  progress,
  retrying,
  confirmingRemove,
  rebuildError,
  onRebuild,
  onStop,
  onDownload,
  onRename,
  onAskRemove,
  onKeep,
  onRemove,
}) => {
  const films = list.dataset?.titles.length ?? list.titles.length;
  const facts = listFacts(list, homeRegion);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const renameButtonRef = useRef<HTMLButtonElement>(null);
  const removeButtonRef = useRef<HTMLButtonElement>(null);
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  /** Set when rename closes, so focus returns to the pencil once it is back. */
  const returnToRename = useRef(false);
  /** Set when Keep it closes the confirmation, so focus returns to Remove. */
  const returnToRemove = useRef(false);
  const shown = listDisplayName(list);

  const closeRename = () => {
    returnToRename.current = true;
    setRenaming(false);
  };

  useLayoutEffect(() => {
    if (renaming && !confirmingRemove) {
      nameRef.current?.focus();
      nameRef.current?.select();
    }
  }, [renaming, confirmingRemove]);

  useLayoutEffect(() => {
    if (confirmingRemove || renaming || !returnToRename.current) return;
    returnToRename.current = false;
    focusControl(renameButtonRef.current);
  }, [renaming, confirmingRemove]);

  useLayoutEffect(() => {
    if (confirmingRemove) {
      setRenaming(false);
      focusControl(keepButtonRef.current);
      return;
    }
    if (!returnToRemove.current) return;
    returnToRemove.current = false;
    focusControl(removeButtonRef.current);
  }, [confirmingRemove]);

  const startRename = () => {
    setDraft(shown);
    setRenaming(true);
  };

  const saveRename = () => {
    const next = withListTitle(list, draft);
    closeRename();
    if ((next.title ?? '') === (list.title ?? '')) return;
    onRename(next);
  };

  return (
    <section className="page-section">
      <div className="list-row">
        <div className="list-row-head">
          {renaming ? (
            <form
              className="rename-row"
              onSubmit={(e) => {
                e.preventDefault();
                saveRename();
              }}
            >
              <input
                ref={nameRef}
                className="input-control"
                aria-label="List name"
                value={draft}
                maxLength={80}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    closeRename();
                  }
                }}
              />
              <div className="rename-actions">
                <button
                  type="submit"
                  className="text-btn is-strong"
                  disabled={!draft.trim() || isBuilding}
                >
                  Save
                </button>
                <button type="button" className="text-btn" onClick={closeRename}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="list-row-title">
              <h2 className="view-title list-row-name">{shown}</h2>
              <button
                ref={renameButtonRef}
                type="button"
                className="icon-btn"
                aria-label="Rename"
                title="Rename"
                disabled={isBuilding}
                onClick={startRename}
              >
                <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.25"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    d="M9.4 2.8l3.8 3.8M2.6 10.8L9 4.4l2.6 2.6-6.4 6.4H2.6v-2.6z"
                  />
                </svg>
              </button>
            </div>
          )}
        </div>
        <p className="list-row-meta">
          {count(films, 'film')} · built {builtOn(list.updatedAt)}
        </p>
        {facts.length > 0 && <p className="list-row-facts">{facts.join(' · ')}</p>}
        {rebuilding && progress && <ProgressLine progress={progress} retrying={retrying} />}
        {!renaming && (
          <div className="list-row-actions">
            <button className="text-btn" disabled={isBuilding} onClick={onRebuild}>
              {rebuilding ? 'Rebuilding…' : rebuildError ? 'Try again' : 'Rebuild'}
            </button>
            {rebuilding && (
              <button className="text-btn" onClick={onStop}>
                Stop
              </button>
            )}
            {list.dataset && (
              <button type="button" className="text-btn list-backup" onClick={onDownload}>
                Download backup
              </button>
            )}
            <span className="list-row-icons">
              {!confirmingRemove && (
                <button
                  ref={removeButtonRef}
                  type="button"
                  className="icon-btn is-danger"
                  aria-label="Remove"
                  title="Remove"
                  disabled={isBuilding}
                  onClick={onAskRemove}
                >
                  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                    <path
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3.4 4.4h9.2M6.2 4.4V3.1h3.6v1.3M4.5 4.4l.5 8.4h6l.5-8.4M6.7 6.7v4M9.3 6.7v4"
                    />
                  </svg>
                </button>
              )}
            </span>
          </div>
        )}
        {rebuildError && (
          <p className="form-error" role="alert">
            {rebuildError}
          </p>
        )}
        {confirmingRemove && (
          <div className="delete-confirm" role="alert">
            <p>
              Remove your list from this browser and return to the {COLLECTION_NAME}? Its hidden
              dates go with it, and it can&apos;t be undone.
            </p>
            <div className="list-row-actions">
              <button
                className="text-btn is-danger is-strong"
                disabled={isBuilding}
                onClick={onRemove}
              >
                Yes, remove
              </button>
              <button
                ref={keepButtonRef}
                type="button"
                className="text-btn"
                onClick={() => {
                  returnToRemove.current = true;
                  onKeep();
                }}
              >
                Keep it
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="section-note">
        To restore a <code>dates.json</code> backup here, open Replace list. You can also import it
        on another device.
      </p>
    </section>
  );
};
