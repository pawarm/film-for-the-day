import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { filmPremise } from '../cardContent';
import { uniqueNames } from '../engine/credits';
import { filmLinks } from '../engine/links';
import { isReleaseKind, localTitle, type HomeRegion } from '../engine/region';
import { formatRuntime } from '../engine/runtime';
import type { TitleRecord } from '../engine/types';
import { filmDetailText } from '../interfaceText';
import { FilmExternalLink, FilmReferences } from './FilmExternalLink';

interface WatchAction {
  watched: boolean;
  markWatched: () => void;
}

interface FilmDetailModalProps {
  film: TitleRecord | null;
  homeRegion: HomeRegion;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
  watchAction?: WatchAction;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Dialog focus handling: focus moves into the dialog when it opens, Tab stays
 * inside it, Escape closes it, and focus returns to its trigger on close.
 */
function useDialogFocus(
  open: boolean,
  onClose: () => void,
  returnFocusRef?: FilmDetailModalProps['returnFocusRef']
) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    // A touch or screen-reader activation can open the sheet without focusing its trigger.
    const trigger = returnFocusRef?.current;
    const previous = trigger?.isConnected
      ? trigger
      : (document.activeElement as HTMLElement | null);
    dialogRef.current?.focus({ preventScroll: true });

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
      // Some browser keyboard settings can skip the sheet's buttons and links.
      e.preventDefault();
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (item) => item.tabIndex >= 0 && item.getClientRects().length > 0
      );
      const active = items.findIndex((item) => item === document.activeElement);
      if (e.shiftKey) {
        (items[active - 1] ?? items.at(-1))?.focus();
      } else {
        (items[active + 1] ?? items[0])?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open, returnFocusRef]);

  return dialogRef;
}

export const FilmDetailModal: React.FC<FilmDetailModalProps> = ({
  film: openFilm,
  homeRegion: openRegion,
  onClose,
  returnFocusRef,
  watchAction,
}) => {
  const [lastOpen, setLastOpen] = useState<{
    film: TitleRecord;
    region: HomeRegion;
    watchAction?: WatchAction;
  } | null>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useDialogFocus(openFilm !== null, onClose, returnFocusRef);

  useLayoutEffect(() => {
    if (openFilm) {
      setLastOpen({ film: openFilm, region: openRegion, watchAction });
      return;
    }
    const backdrop = backdropRef.current;
    if (!backdrop) return;
    if (!backdrop.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setLastOpen(null);
      return;
    }
    // Fade the outgoing sheet in place so the live page can receive input underneath it.
    const fade = backdrop.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 100,
      easing: 'ease-out',
      fill: 'forwards',
    });
    fade.onfinish = () => setLastOpen(null);
    return () => fade.cancel();
  }, [openFilm, openRegion, watchAction]);

  const displayedFilm = openFilm ? { film: openFilm, region: openRegion, watchAction } : lastOpen;
  if (!displayedFilm) return null;
  const { film, region: homeRegion, watchAction: displayedWatchAction } = displayedFilm;
  const localized = localTitle(film.title, film.title_pl, homeRegion);
  const runtime = formatRuntime(film.runtime_seconds);
  const premise = filmPremise(film);
  const releaseYears = film.dates.flatMap(({ kind, year }) =>
    isReleaseKind(kind) && year ? [year] : []
  );
  const trailerYear = film.year ?? (releaseYears.length ? Math.min(...releaseYears) : null);
  const trailerQuery = [film.title, trailerYear, 'official trailer'].filter(Boolean).join(' ');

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
    <div
      ref={backdropRef}
      className="sheet-backdrop"
      inert={!openFilm}
      onClick={openFilm ? onClose : undefined}
    >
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
          <button type="button" className="text-btn sheet-close" onClick={onClose}>
            Close
          </button>
          <span className="sheet-caption">Film details</span>
        </div>

        <header className="sheet-head">
          <h2 id="film-detail-title" className="sheet-title">
            {film.title}
            {film.year ? <span className="sheet-year"> {film.year}</span> : null}
          </h2>
          {localized && <p className="sheet-local">{localized}</p>}
          {premise && <p className="sheet-premise">{premise}</p>}
          {displayedWatchAction && (
            <button
              type="button"
              className="btn sheet-watch"
              aria-disabled={displayedWatchAction.watched || undefined}
              onClick={displayedWatchAction.watched ? undefined : displayedWatchAction.markWatched}
            >
              <span aria-live="polite">
                {displayedWatchAction.watched ? 'Watched' : 'Mark as watched'}
              </span>
            </button>
          )}
          <dl className="sheet-credits">
            {runtime && (
              <div>
                <dt>Running time</dt>
                <dd>{runtime}</dd>
              </div>
            )}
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
        <div className="sheet-links">
          <FilmReferences
            key={film.id}
            filmId={film.id}
            links={filmLinks(film, homeRegion)}
            className="text-btn"
          />
          <FilmExternalLink
            className="text-btn"
            label={filmDetailText.trailer}
            href={`https://www.youtube.com/results?search_query=${encodeURIComponent(trailerQuery)}`}
          />
        </div>
      </div>
    </div>
  );
};
