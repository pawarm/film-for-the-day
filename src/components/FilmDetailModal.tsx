import React, { useEffect, useRef } from 'react';
import { visibleDates } from '../engine/dateEdits';
import {
  holidayLabel,
  kindLabel,
  longDate,
  nextOccurrence,
  premierePhrase,
  shortDayMonth,
} from '../engine/dateLabels';
import { filmLinks } from '../engine/links';
import { type CalDate, diffDays, parseIsoDateString } from '../engine/calendar';
import {
  dateVisibleInRegion,
  isReleaseKind,
  localTitle,
  type HomeRegion,
} from '../engine/region';
import type { DateEntry, TitleRecord } from '../engine/types';

interface FilmDetailModalProps {
  film: TitleRecord | null;
  homeRegion: HomeRegion;
  defaultIso: string;
  onClose: () => void;
  /** Show this day on the card. */
  onJumpTo: (date: CalDate) => void;
  onHideDate: (titleId: string, item: DateEntry) => void;
  onShowDate: (titleId: string, item: DateEntry) => void;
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

export const FilmDetailModal: React.FC<FilmDetailModalProps> = ({
  film,
  homeRegion,
  defaultIso,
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
  // holiday) are left out; dates you hid stay, at the end, so you can bring them back.
  const rows = (film.dates || [])
    .filter((d) => dateVisibleInRegion(d, homeRegion))
    .map((d) => {
      const next = nextOccurrence(d, onScreen);
      return { d, next, daysAway: next ? diffDays(next, onScreen) : Infinity };
    })
    .sort((a, b) => {
      if (!!a.d.hidden !== !!b.d.hidden) return a.d.hidden ? 1 : -1;
      return a.daysAway - b.daysAway;
    });
  // Rows run soonest first, so the year changes at most once: a divider marks it
  // instead of a year on every row. The hidden dates at the end start over.
  const yearDividers: Array<number | null> = [];
  let runningYear = onScreen.year;
  rows.forEach(({ d, next }, idx) => {
    if (idx > 0 && !!rows[idx - 1].d.hidden !== !!d.hidden) runningYear = onScreen.year;
    if (next && next.year !== runningYear) {
      runningYear = next.year;
      yearDividers.push(next.year);
    } else {
      yearDividers.push(null);
    }
  });
  const shownCount = visibleDates(rows.map((r) => r.d)).length;
  const hiddenCount = rows.length - shownCount;

  const credits: Array<[string, string[] | undefined]> = [
    [film.directors?.length === 1 ? 'Director' : 'Directors', film.directors],
    [film.writers?.length === 1 ? 'Writer' : 'Writers', film.writers],
    ['Music', film.composers],
    ['Based on', film.authors],
    ['Cinematography', film.cinematographers],
    ['Editing', film.editors],
    [film.producers?.length === 1 ? 'Producer' : 'Producers', film.producers],
    ['Cast', film.cast],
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
          <button className="text-btn is-strong" onClick={onClose}>
            ← Close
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

          {rows.length === 0 ? (
            <p className="section-lede">No dates for this film yet.</p>
          ) : (
            <ul className="fact-rows">
              {rows.map(({ d, next, daysAway }, idx) => {
                const { main, detail } = factLine(d);
                const onDay = daysAway === 0;
                const newYear = yearDividers[idx];
                return (
                  <React.Fragment key={`${d.id || d.date}-${d.kind}-${d.person}-${idx}`}>
                    {newYear !== null && <li className="fact-year">{newYear}</li>}
                    <li
                      className={`fact-row ${d.hidden ? 'is-hidden' : ''} ${onDay ? 'is-on-day' : ''}`}
                    >
                      {next ? (
                        <button
                          className="fact-day"
                          onClick={() => {
                            onJumpTo(next);
                            onClose();
                          }}
                          title={`Show ${longDate(next)}`}
                          aria-label={`Show ${longDate(next)}`}
                        >
                          {shortDayMonth(next)}
                        </button>
                      ) : (
                        <span className="fact-day">—</span>
                      )}
                      <div className="fact-body">
                        <span className="fact-main">{main}</span>
                        {detail.length > 0 && (
                          <span className="fact-detail">{detail.join(' · ')}</span>
                        )}
                      </div>
                      {d.hidden ? (
                        <button
                          className="text-btn"
                          onClick={() => onShowDate(film.id, d)}
                          title="Show this date again"
                        >
                          Show
                        </button>
                      ) : (
                        <button
                          className="text-btn"
                          onClick={() => onHideDate(film.id, d)}
                          title="Leave this date out of daily picks"
                        >
                          Hide
                        </button>
                      )}
                    </li>
                  </React.Fragment>
                );
              })}
            </ul>
          )}

        </section>
      </div>
    </div>
  );
};
