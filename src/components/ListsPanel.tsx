import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isDatesBackup, parseContent } from '../engine/adapters';
import { buildDatasetInBrowser } from '../engine/build';
import { MONTHS, parseIsoDateString } from '../engine/calendar';
import type { BackupHistory } from '../engine/backup';
import { mergeBackupHistory } from '../prefs';
import { countHomePremieres, regionLabel, type HomeRegion } from '../engine/region';
import {
  clearYourList,
  COLLECTION_NAME,
  DEFAULT_LIST_KEY,
  YOUR_LIST_LABEL,
  ListChangedError,
  readYourListRevision,
  saveYourList,
  SharedCache,
  type StoredList,
} from '../engine/storage';
import type { BuildProgress } from '../engine/types';
import { WikidataRequestError } from '../engine/wikidata';
import { DownloadBackup } from './DownloadBackup';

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
  keptCurrentList?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}> = ({ summary, onShowCard, keptCurrentList, ref }) => {
  const { films, unit, dropped, unmatched, series = 0 } = summary;
  return (
    <div ref={ref} className="build-summary" role="status" tabIndex={-1}>
      <p className="build-summary-head">
        {films > 0
          ? `Added ${count(films, 'film')} to your list.`
          : 'No films could be added to your list.'}
      </p>
      {keptCurrentList && <p>Your current list is safe.</p>}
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
  /** Your list, or the collection until you build one. */
  list: StoredList;
  history: BackupHistory;
  onHistoryRestored?: (history: BackupHistory) => void;
  homeRegion: HomeRegion;
  includeCollection: boolean;
  onIncludeCollectionChange: (enabled: boolean) => void;
  onShowCard: () => void;
  /** A new list was saved. Open the card when there is no import summary to show. */
  onListBuilt: (showCard: boolean) => Promise<void>;
  /** The list was rebuilt or cleared. */
  onListChanged: () => Promise<void>;
}

/**
 * The list tab: build your list from an export or IDs, or manage the one you
 * have. A browser holds one list: a new one replaces it, and removing it brings
 * the collection back.
 */
export const ListsPanel: React.FC<ListsPanelProps> = ({
  list,
  history,
  onHistoryRestored,
  homeRegion,
  includeCollection,
  onIncludeCollectionChange,
  onShowCard,
  onListBuilt,
  onListChanged,
}) => {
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
  const focusImport = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  /** Move focus to the build summary when it appears. */
  const focusSummary = useRef(false);
  /**
   * After a list is removed, the section that held it is gone. Focus moves to
   * the heading that takes its place, so the keyboard does not fall back to the page.
   * Opening on the collection does not count: nothing was just removed.
   */
  const hadYourList = useRef(!list.isBuiltin);
  const isBuilding = busy !== null;
  const addingNew = busy === 'new';
  const yours = list.isBuiltin ? null : list;
  const pastedText = pasted.trim();
  const restoring = useMemo(
    () => (pastedText ? isDatesBackup(pastedText) : chosen?.backup === true),
    [pastedText, chosen]
  );

  useLayoutEffect(() => {
    const hasYourList = !list.isBuiltin;
    if (focusImport.current || (hadYourList.current && !hasYourList)) {
      focusImport.current = false;
      focusControl(addHeadingRef.current);
    }
    hadYourList.current = hasYourList;
  }, [list.isBuiltin]);

  useLayoutEffect(() => {
    if (!focusSummary.current || !summaryRef.current) return;
    focusSummary.current = false;
    summaryRef.current.focus();
  }, [summary, isBuilding]);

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
  };

  const chooseFile = (backupOnly = false) => {
    const input = fileInputRef.current;
    if (isBuilding || !input) return;
    input.accept = backupOnly ? '.json' : '.csv,.txt,.json';
    input.value = '';
    input.click();
  };

  /** A saved import is finished. The summary stays. A failed build never gets here. */
  const clearImportDraft = () => {
    setPasted('');
    setChosen(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImportAndBuild = async () => {
    if (isBuilding || writing.current) return;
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
      parsed = parseContent(raw, DEFAULT_LIST_KEY);
    } catch (err) {
      setErrorMsg(`Couldn't read that: ${String(err)}`);
      return;
    }

    if (parsed.titles.length === 0 && !parsed.prebuiltDataset && !parsed.backupHistory) {
      setErrorMsg(
        parsed.skippedSeries > 0
          ? 'Everything in there is a TV series. Only films can be added.'
          : 'No films found. Use an IMDb or Letterboxd export, IMDb links or tt… IDs, or a Film for the Day backup.'
      );
      return;
    }

    setShowReplace(true);
    writing.current = true;
    setBusy('new');
    setProgress(null);
    const controller =
      parsed.prebuiltDataset || parsed.backupHistory ? null : new AbortController();
    abortRef.current = controller;

    try {
      if (parsed.prebuiltDataset) {
        const meta = {
          ...parsed.prebuiltDataset.meta,
          list: DEFAULT_LIST_KEY,
          ...(parsed.skippedSeries > 0 ? { skipped_series: parsed.skippedSeries } : {}),
        };
        delete meta.title;
        const dataset = { ...parsed.prebuiltDataset, meta };
        await saveYourList(
          {
            name: DEFAULT_LIST_KEY,
            titles: parsed.titles,
            dataset,
            source: { kind: 'dates_json', file: sourceFile || 'pasted.json' },
            updatedAt: new Date().toISOString().slice(0, 10),
          },
          await readYourListRevision(),
          parsed.backupHistory
        );
        if (parsed.backupHistory) onHistoryRestored?.(parsed.backupHistory);
        clearImportDraft();
        setShowReplace(false);
        await onListBuilt(true);
        return;
      }

      if (parsed.backupHistory) {
        mergeBackupHistory(parsed.backupHistory);
        onHistoryRestored?.(parsed.backupHistory);
        clearImportDraft();
        setShowReplace(false);
        onShowCard();
        return;
      }

      const revision = await readYourListRevision();
      const cache = await SharedCache.load();
      const { dataset, resolvedTitles } = await buildDatasetInBrowser(
        DEFAULT_LIST_KEY,
        parsed.titles,
        {
          cache,
          onProgress: setProgress,
          onRetrying: setRetrying,
          signal: controller?.signal,
          skippedSeries: parsed.skippedSeries,
        }
      );

      controller?.signal.throwIfAborted();
      const unmatched = resolvedTitles
        .filter((t) => !t.id)
        .map((t) => (t.year ? `${t.title} (${t.year})` : t.title));
      const series = dataset.meta.skipped_series ?? 0;
      const importSummary: BuildSummary = {
        films: dataset.titles.length,
        unit: parsed.kind === 'text_ids' ? 'line' : 'row',
        dropped: parsed.dropped,
        unmatched,
        series,
      };
      if (importSummary.films === 0) {
        focusSummary.current = true;
        setSummary(importSummary);
        return;
      }

      abortRef.current = null;
      setBusy('saving');
      await saveYourList(
        {
          name: DEFAULT_LIST_KEY,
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

      const hasOmissions = parsed.dropped.length > 0 || unmatched.length > 0 || series > 0;
      clearImportDraft();
      setShowReplace(false);
      await onListBuilt(!hasOmissions);
      if (hasOmissions) {
        // Something was left out: stay here and say what, rather than hide it behind the card.
        // The note sits under the list it describes, in view, and takes focus from the form.
        focusSummary.current = true;
        setSummary(importSummary);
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
                : parsed.backupHistory
                  ? 'Couldn’t restore the backup. Try again with the same import.'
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

  const emptyImport = summary?.films === 0;
  const summaryInForm = !yours || emptyImport;
  const summaryNote = summary && !isBuilding && (
    <BuildSummaryNote
      ref={summaryRef}
      summary={summary}
      onShowCard={onShowCard}
      keptCurrentList={!!yours && emptyImport}
    />
  );

  return (
    <div className="page-sections">
      {yours && (
        <YourListSection
          list={yours}
          history={history}
          homeRegion={homeRegion}
          isBuilding={isBuilding}
          rebuilding={busy === 'rebuild'}
          progress={busy === 'rebuild' ? progress : null}
          retrying={retrying}
          confirmingRemove={confirmingRemove}
          rebuildError={failedBuild?.kind === 'rebuild' ? failedBuild.message : null}
          onRebuild={() => void handleRebuild(yours)}
          onStop={() => abortRef.current?.abort()}
          onAskRemove={() => setConfirmingRemove(true)}
          onKeep={() => setConfirmingRemove(false)}
          onRemove={() => void handleRemove()}
        >
          {!summaryInForm && summaryNote}
        </YourListSection>
      )}
      {yours && (
        <section className="page-section">
          <h3 className="section-title">Recommendations</h3>
          <label className="recommendation-setting">
            <input
              type="checkbox"
              checked={includeCollection}
              onChange={(e) => onIncludeCollectionChange(e.target.checked)}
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
        <h2 ref={addHeadingRef} className="section-title" tabIndex={-1}>
          {yours ? 'Replace your list' : 'Add your list'}
        </h2>
        <p className="section-lede">
          Your list stays in this browser.
          {yours && <> A new list replaces your current list.</>}
        </p>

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
        <div
          className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
          role="button"
          tabIndex={0}
          aria-label={
            chosen ? `Chosen file: ${chosen.name}. Choose another file` : 'Choose a file to import'
          }
          aria-describedby="import-list-file-hint"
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
          onClick={() => chooseFile()}
          onKeyDown={(e) => {
            if (!isBuilding && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              chooseFile();
            }
          }}
        >
          <span className="dropzone-main">{chosen ? chosen.name : 'Choose a file'}</span>
          <span id="import-list-file-hint" className="dropzone-hint">
            IMDb or Letterboxd CSV · IMDb IDs (.txt)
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
          <button
            className="btn btn-primary"
            disabled={isBuilding || (!chosen && !pastedText)}
            aria-describedby="list-import-notice"
            onClick={() => void handleImportAndBuild()}
          >
            {addingNew
              ? restoring
                ? 'Restoring…'
                : 'Building…'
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
        <p id="list-import-notice" className="field-note">
          {restoring
            ? 'Backup restore runs in this browser.'
            : 'Building a list may look up film details on Wikidata using IMDb IDs or film titles and years.'}
        </p>

        <div className="import-backup">
          <button
            type="button"
            className="card-link"
            disabled={isBuilding}
            aria-describedby="import-backup-hint"
            onClick={() => chooseFile(true)}
          >
            Choose a backup file
          </button>
          <p id="import-backup-hint" className="field-note">
            A JSON backup can restore your list and add watched and hidden films.
          </p>
          <details className="field-note">
            <summary>Older backups</summary>
            <p>
              A <code>dates.json</code> file restores your list.
            </p>
          </details>
        </div>

        {addingNew && progress && <ProgressLine progress={progress} retrying={retrying} />}
        {summaryInForm && summaryNote}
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
  history: BackupHistory;
  homeRegion: HomeRegion;
  isBuilding: boolean;
  rebuilding: boolean;
  progress: BuildProgress | null;
  retrying: boolean;
  confirmingRemove: boolean;
  rebuildError: string | null;
  onRebuild: () => void;
  onStop: () => void;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
  /** What the latest import left out, shown under the list it built. */
  children?: React.ReactNode;
}> = ({
  list,
  history,
  homeRegion,
  isBuilding,
  rebuilding,
  progress,
  retrying,
  confirmingRemove,
  rebuildError,
  onRebuild,
  onStop,
  onAskRemove,
  onKeep,
  onRemove,
  children,
}) => {
  const films = list.dataset?.titles.length ?? list.titles.length;
  const facts = listFacts(list, homeRegion);
  const removeButtonRef = useRef<HTMLButtonElement>(null);
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  /** Set when Keep it closes the confirmation, so focus returns to Remove. */
  const returnToRemove = useRef(false);
  useLayoutEffect(() => {
    if (confirmingRemove) {
      focusControl(keepButtonRef.current);
      return;
    }
    if (!returnToRemove.current) return;
    returnToRemove.current = false;
    focusControl(removeButtonRef.current);
  }, [confirmingRemove]);

  return (
    <section className="page-section">
      <div className="list-row">
        <h2 className="view-title list-row-name">{YOUR_LIST_LABEL}</h2>
        <p className="list-row-meta">
          {count(films, 'film')} · built {builtOn(list.updatedAt)}
        </p>
        {facts.length > 0 && <p className="list-row-facts">{facts.join(' · ')}</p>}
        {rebuilding && progress && <ProgressLine progress={progress} retrying={retrying} />}
        <div className="list-row-actions">
          <button className="text-btn" disabled={isBuilding} onClick={onRebuild}>
            {rebuilding ? 'Rebuilding…' : rebuildError ? 'Try again' : 'Rebuild'}
          </button>
          {rebuilding && (
            <button className="text-btn" onClick={onStop}>
              Stop
            </button>
          )}
          {list.dataset && <DownloadBackup dataset={list.dataset} history={history} />}
          <span className="list-row-icons">
            {!confirmingRemove && (
              <button
                ref={removeButtonRef}
                type="button"
                className="icon-btn is-danger"
                aria-label="Remove your list"
                title="Remove your list"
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
        {rebuildError && (
          <p className="form-error" role="alert">
            {rebuildError}
          </p>
        )}
        {confirmingRemove && (
          <div className="delete-confirm" role="alert">
            <p>
              Remove your list from this browser and return to the {COLLECTION_NAME}? This
              can&apos;t be undone.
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
      {children}
      <p className="section-note">
        To restore a backup here, open Replace list. You can also import it on another device.
      </p>
    </section>
  );
};
