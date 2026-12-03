import React, { useEffect, useRef } from 'react';
import { dateFingerprint } from '../engine/dateEdits';
import {
  holidayLabel,
  kindLabel,
  longDate,
  premierePhrase,
  shortDayMonth,
} from '../engine/dateLabels';
import { dateSheetRows, shownDateCount, type DateSheetRow } from '../engine/dateSheet';
import { uniqueNames } from '../engine/credits';
import { filmLinks } from '../engine/links';
import { type CalDate, diffDays, parseIsoDateString, todayCalDate } from '../engine/calendar';
import { collect } from '../engine/pick';
import { isReleaseKind, localTitle, type HomeRegion } from '../engine/region';
import type { DateEntry, TitleRecord } from '../engine/types';

interface FilmDetailModalProps {
  film: TitleRecord | null;
  homeRegion: HomeRegion;
  defaultIso: string;
  today: CalDate;
  onClose: () => void;
  /** Show this day on the card. */
  onJumpTo: (date: CalDate) => void;
  onHideDate: (titleId: string, item: DateEntry | DateEntry[]) => void;
  onShowDate: (titleId: string, item: DateEntry | DateEntry[]) => void;
}

const ROLE_LABELS: Record<string, string> = {
  director: 'Director',
  writer: 'Writer',
  composer: 'Composer',
  cast: 'Cast',
  voice: 'Voice',
  author: 'Source author',
  cinematographer: 'Cinematographer',
  editor: 'Editor',
  producer: 'Producer',
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Dialog focus handling: focus moves into the dialog when it opens, Tab stays
 * inside it, Escape closes it, and focus goes back where it was on close.
 */
function useDialogFocus(open: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [open]);

  return dialogRef;
}

/** The same film with every hidden date counted again. */
function withHiddenShown(film: TitleRecord): TitleRecord {
  return {
    ...film,
    dates: (film.dates || []).map((d) => {
      if (!d.hidden) return d;
      const { hidden: _hidden, ...rest } = d;
      return rest;
    }),
  };
}

/** Whether this film would be on the card for `on`. */
function matchesDay(film: TitleRecord, on: CalDate, region: HomeRegion): boolean {
  return collect([film], on, 0, region).length > 0;
}

function yearMarks(rows: DateSheetRow[], onScreen: CalDate): Array<number | null> {
  const marks: Array<number | null> = [];
  let runningYear = onScreen.year;
  for (const { next } of rows) {
    if (next && next.year !== runningYear) {
      runningYear = next.year;
      marks.push(next.year);
    } else {
      marks.push(null);
    }
  }
  return marks;
}

function hideTarget(items: DateEntry[]): DateEntry | DateEntry[] {
  return items.length === 1 ? items[0] : items;
}

/** "today", or "1 December", with the year when it isn't this one. */
function dayPhrase(on: CalDate): string {
  const today = todayCalDate();
  if (diffDays(on, today) === 0) return 'today';
  return on.year === today.year ? longDate(on).replace(/ \d{4}$/, '') : longDate(on);
}

/** "World premiere (Tokyo International Film Festival) 1 November 2023" → without the date. */
function withoutTrailingDate(text: string): string {
  return text.replace(/\s+\d{1,2} [A-Z][a-z]+ \d{4}\.?$/, '').trim();
}

/**
 * One date as a short line: what it is, then the details in a quieter line.
 * The day itself sits in its own column, so the text doesn't repeat it.
 */
export function factLine(d: DateEntry): { main: string; detail: string[] } {
  const detail: string[] = [];
  let main: string;

  if ((d.kind === 'birth' || d.kind === 'death') && d.person) {
    main = d.person;
    if (d.role && ROLE_LABELS[d.role]) detail.push(ROLE_LABELS[d.role]);
    const verb = d.kind === 'birth' ? 'born' : 'died';
    detail.push(d.year ? `${verb} ${d.year}` : verb);
  } else if (isReleaseKind(d.kind)) {
    main = (d.description && premierePhrase(withoutTrailingDate(d.description))) || kindLabel(d.kind);
    if (d.year) detail.push(String(d.year));
  } else {
    main =
      d.description?.trim() ||
      (d.holiday_name ? holidayLabel(d.holiday_name) : kindLabel(d.kind));
    detail.push(kindLabel(d.kind));
    if (d.year) detail.push(String(d.year));
  }

  if (d.source === 'user') detail.push('added by you');
  return { main, detail };
}

const SOURCE_LABELS = new Map([
  ['imdb', 'IMDb'],
  ['tmdb', 'TMDB'],
  ['wikidata', 'Wikidata'],
  ['wikipedia', 'Wikipedia'],
]);

function groupedReleaseSources({ item, items }: DateSheetRow): string | null {
  if (items.length < 2 || !isReleaseKind(item.kind)) return null;
  const sources = new Set<string>();
  for (const date of [item, ...items]) {
    const source = date.source?.trim();
    if (!source || source.toLowerCase() === 'user') continue;
    sources.add(SOURCE_LABELS.get(source.toLowerCase()) ?? source);
  }
  if (sources.size === 0) return null;
  return `${sources.size === 1 ? 'Source' : 'Sources'}: ${[...sources].join(', ')}`;
}

/** An eye. Slashed when the date is hidden. */
const EyeIcon: React.FC<{ off?: boolean }> = ({ off = false }) => (
  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      d="M1.6 8s2.3-3.3 6.4-3.3S14.4 8 14.4 8s-2.3 3.3-6.4 3.3S1.6 8 1.6 8z"
    />
    <circle cx="8" cy="8" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.25" />
    {off && (
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        d="M3.2 12.6L12.8 3.4"
      />
    )}
  </svg>
);

const FactRows: React.FC<{
  rows: DateSheetRow[];
  onScreen: CalDate;
  today: CalDate;
  quiet?: boolean;
  filmId: string;
  onJumpTo: (date: CalDate) => void;
  onClose: () => void;
  onHideDate: (titleId: string, item: DateEntry | DateEntry[]) => void;
  onShowDate: (titleId: string, item: DateEntry | DateEntry[]) => void;
}> = ({ rows, onScreen, today, quiet = false, filmId, onJumpTo, onClose, onHideDate, onShowDate }) => {
  const yearDividers = yearMarks(rows, onScreen);
  return (
    <ul className="fact-rows">
      {rows.map((row, idx) => {
        const { main, detail } = factLine(row.item);
        const sources = groupedReleaseSources(row);
        if (sources) detail.push(sources);
        const onDay = row.daysAway === 0;
        const newYear = yearDividers[idx];
        const key = row.items.map((d) => dateFingerprint(d)).join('/');
        const future = row.next && diffDays(row.next, today) > 0;
        const identity = row.next ? `${longDate(row.next)}, ${main}` : main;
        const jump = row.next ? (future ? longDate(row.next) : `Go to ${longDate(row.next)}`) : undefined;
        return (
          <React.Fragment key={key || idx}>
            {newYear !== null && <li className="fact-year">{newYear}</li>}
            <li
              className={`fact-row ${row.hidden ? 'is-hidden' : ''} ${onDay ? 'is-on-day' : ''} ${
                quiet ? 'is-quiet' : ''
              }`}
            >
              {row.next ? (
                <button
                  className="fact-day"
                  disabled={!!future}
                  onClick={() => {
                    if (future || !row.next) return;
                    onJumpTo(row.next);
                    onClose();
                  }}
                  title={jump}
                  aria-label={jump}
                >
                  {shortDayMonth(row.next)}
                </button>
              ) : (
                <span className="fact-day">—</span>
              )}
              <div className="fact-body">
                <span className="fact-main">{main}</span>
                {(detail.length > 0 || row.hidden) && (
                  <span className="fact-detail">
                    {[...detail, row.hidden ? 'hidden' : null].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
              {row.hidden ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Show this date again, ${identity}`}
                  title={`Show this date again, ${identity}`}
                  onClick={() => onShowDate(filmId, hideTarget(row.items))}
                >
                  <EyeIcon off />
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Hide this date, ${identity}`}
                  title={`Hide this date, ${identity}`}
                  onClick={() => onHideDate(filmId, hideTarget(row.items))}
                >
                  <EyeIcon />
                </button>
              )}
            </li>
          </React.Fragment>
        );
      })}
    </ul>
  );
};

export const FilmDetailModal: React.FC<FilmDetailModalProps> = ({
  film,
  homeRegion,
  defaultIso,
  today,
  onClose,
  onJumpTo,
  onHideDate,
  onShowDate,
}) => {
  const dialogRef = useDialogFocus(film !== null, onClose);

  if (!film) return null;
  const localized = localTitle(film.title, film.title_pl, homeRegion);
  const onScreen = parseIsoDateString(defaultIso);

  // Dates that can't pick the film where you live (another country's premiere or
  // holiday) are left out. Duplicate premieres of the same day fold into one
  // row. Dates you hid stay where they were, marked hidden.
  const rows = dateSheetRows(film, onScreen, homeRegion);
  // Hidden dates are why this film left the day on screen.
  const offBecauseHidden =
    !matchesDay(film, onScreen, homeRegion) &&
    matchesDay(withHiddenShown(film), onScreen, homeRegion);
  const shownCount = shownDateCount(film, onScreen, homeRegion);
  const hiddenCount = rows.filter((r) => r.hidden).length;

  const directors = uniqueNames(film.directors);
  const writers = uniqueNames(film.writers);
  const producers = uniqueNames(film.producers);
  const credits: Array<[string, string[]]> = [
    [directors.length === 1 ? 'Director' : 'Directors', directors],
    [writers.length === 1 ? 'Writer' : 'Writers', writers],
    ['Music', uniqueNames(film.composers)],
    ['Based on', uniqueNames(film.authors)],
    ['Cinematography', uniqueNames(film.cinematographers)],
    ['Editing', uniqueNames(film.editors)],
    [producers.length === 1 ? 'Producer' : 'Producers', producers],
    ['Cast', uniqueNames(film.cast)],
  ];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="film-detail-title"
        tabIndex={-1}
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-top">
          <button type="button" className="day-arrow" aria-label="Close" onClick={onClose}>
            ←
          </button>
          <div className="sheet-links">
            {filmLinks(film, homeRegion).map((link) => (
              <a key={link.label} className="text-btn" href={link.href} target="_blank" rel="noreferrer">
                {link.label} ↗
              </a>
            ))}
          </div>
        </div>

        <header className="sheet-head">
          <h2 id="film-detail-title" className="sheet-title">
            {film.title}
            {film.year ? <span className="sheet-year"> {film.year}</span> : null}
          </h2>
          {localized && <p className="sheet-local">{localized}</p>}
          <dl className="sheet-credits">
            {credits.map(([label, names]) =>
              names && names.length > 0 ? (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{names.join(', ')}</dd>
                </div>
              ) : null
            )}
          </dl>
        </header>

        <section className="page-section">
          <h3 className="section-title">
            Dates
            <span className="section-title-note">
              {shownCount}
              {hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ''} · next first
            </span>
          </h3>

          {offBecauseHidden && (
            <p className="section-lede" role="status">
              This film is off {dayPhrase(onScreen)} because{' '}
              {hiddenCount === 1 ? 'a date is hidden' : 'dates are hidden'}.
            </p>
          )}

          {rows.length === 0 ? (
            <p className="section-lede">No dates for this film yet.</p>
          ) : (
            <FactRows
              rows={rows}
              onScreen={onScreen}
              today={today}
              filmId={film.id}
              onJumpTo={onJumpTo}
              onClose={onClose}
              onHideDate={onHideDate}
              onShowDate={onShowDate}
            />
          )}

        </section>
      </div>
    </div>
  );
};
