import React, { useEffect, useId, useMemo, useRef } from 'react';
import { addDays, type CalDate, fmtDmy, todayCalDate } from '../engine/calendar';
import { COLLECTION_NAME } from '../engine/storage';
import { creditByline } from '../engine/credits';
import { cardLinks } from '../engine/links';
import { nearDayTag, reasonSentence, typeLabel, WILDCARD_REASON } from '../engine/wording';
import { localTitle, type HomeRegion } from '../engine/region';
import type { PickResult, ScoredReason } from '../engine/types';
import { cardFacts, closestShown, leadOf } from '../cardContent';
import { filmTransitionName } from '../viewTransition';
import { FilmExternalLink } from './FilmExternalLink';
import { TicketFace } from './DailyReveal';
import { ShareLinks } from './ShareLinks';
import { longDate } from '../engine/dateLabels';
import { shareText } from '../interfaceText';

interface TitleCardProps {
  /** Ranked picks for the selected day, best first; on a day with no film of its own,
   *  a film from the day before can be offered as a suggestion. */
  picks: PickResult[];
  previousMatch?: CalDate | null;
  exhausted?: boolean;
  onManageSeen?: () => void;
  onEnableCollection?: () => void;
  completed?: boolean;
  onWatchedToday?: () => void;
  onSeen?: () => void;
  seenNotice?: string | null;
  onUndoSeen?: () => void;
  onUndoCompleted?: () => void;
  selectedDate: CalDate;
  isToday: boolean;
  /** When false, the card keeps the film, its main fact, and the year and director. */
  showExtras: boolean;
  homeRegion: HomeRegion;
  source?: string;
  ticketAction?: { label: string; onClick: () => void };
  shared?: boolean;
  /** Permalink naming the film the card leads with. */
  shareUrl: string;
  onShiftDay: (delta: number) => void;
  onJumpTo: (date: CalDate) => void;
  onInspect?: (id: string) => void;
}

const SWIPE_MIN_PX = 60;
const PAGE_TITLE = 'Film for the Day';

/** The browser tab, and the title handed to the share sheet. */
function pageTitle(filmTitle: string | null | undefined): string {
  const name = filmTitle?.trim();
  return name ? `${name} — ${PAGE_TITLE}` : PAGE_TITLE;
}

/** The browser tab: the film on the card, then the site name. */
function usePageTitle(filmTitle: string | null | undefined) {
  useEffect(() => {
    document.title = pageTitle(filmTitle);
    return () => {
      document.title = PAGE_TITLE;
    };
  }, [filmTitle]);
}

function titleSize(title: string): 'xl' | 'lg' | 'md' | 'sm' {
  const n = title.length;
  if (n <= 10) return 'xl';
  if (n <= 20) return 'lg';
  if (n <= 36) return 'md';
  return 'sm';
}

function factKey(r: ScoredReason): string {
  return `${r.kind}|${r.date ?? ''}|${r.delta}|${r.person ?? ''}`;
}

/** A fact's sentence, led by a small tag when the fact is from a nearby day. */
const FactText: React.FC<{ r: ScoredReason; isToday: boolean }> = ({ r, isToday }) => {
  const tag = nearDayTag(r, { isToday });
  return (
    <>
      {tag && (
        <span className="fact-tag">
          {tag}
          <span className="sr-only">: </span>
        </span>
      )}
      {reasonSentence(r, { isToday })}
    </>
  );
};

/**
 * The film title, with `tail` glued to its last word. The pair is one unit, so
 * a wrap breaks before that word instead of leaving the comma at the start of
 * the next line.
 */
function TitleWithTail({
  title,
  tail,
  onClick,
}: {
  title: string;
  tail: string;
  onClick: () => void;
}) {
  const trimmed = title.trim();
  const split = trimmed.lastIndexOf(' ');
  const head = split === -1 ? '' : trimmed.slice(0, split);
  const last = split === -1 ? trimmed : trimmed.slice(split + 1);
  const comma = tail.startsWith(',') ? ',' : '';
  const aside = tail.startsWith(',') ? tail.slice(1) : tail;
  return (
    <button type="button" className="card-link is-accent" onClick={onClick}>
      {head ? `${head} ` : null}
      <span className="card-reason-unit">
        {last}
        {comma}
        <span className="card-reason-aside">{aside}</span>
      </span>
    </button>
  );
}

export const TitleCard: React.FC<TitleCardProps> = ({
  picks,
  previousMatch,
  exhausted = false,
  onManageSeen,
  onEnableCollection,
  completed = false,
  onWatchedToday,
  onSeen,
  seenNotice,
  onUndoSeen,
  onUndoCompleted,
  selectedDate,
  isToday,
  showExtras,
  homeRegion,
  source,
  ticketAction,
  shared,
  shareUrl,
  onShiftDay,
  onJumpTo,
  onInspect,
}) => {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const seenActionId = useId();
  const watchedActionId = useId();

  const lead = useMemo(() => leadOf(picks), [picks]);
  usePageTitle(lead?.film.title);
  const allFacts = lead ? cardFacts(lead.reasons, lead.film) : [];
  const facts = showExtras ? allFacts : allFacts.slice(0, 1);

  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touchStart.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchCancel: () => {
      touchStart.current = null;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = touchStart.current;
      touchStart.current = null;
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > 2 * Math.abs(dy)) {
        onShiftDay(dx < 0 ? 1 : -1);
        return;
      }
    },
  };

  const seenStatus = (
    <div className="seen-notice" role="status" aria-atomic="true" aria-hidden={!seenNotice}>
      {seenNotice && (
        <>
          <span>{seenNotice} marked as seen.</span>
          <button
            type="button"
            className="text-btn"
            onClick={onUndoSeen}
            aria-label={`Undo marking ${seenNotice} as seen`}
          >
            Undo
          </button>
        </>
      )}
    </div>
  );

  if (!lead) {
    const closest = exhausted ? null : closestShown(picks, selectedDate, todayCalDate());
    const manageSeen = exhausted ? onManageSeen : undefined;
    return (
      <main className="card" {...swipeHandlers}>
        <h1 className="card-title is-empty" data-size="sm" tabIndex={-1}>
          {exhausted
            ? 'You’ve seen all this day’s picks.'
            : isToday
              ? 'No match today.'
              : `No match for ${fmtDmy(selectedDate.day, selectedDate.month)}.`}
        </h1>
        {exhausted && (
          <p className="card-reason">
            Mark a film as unseen to include it in recommendations again.
          </p>
        )}
        {!exhausted && !closest && !previousMatch && (
          <p className="card-reason">
            {onEnableCollection
              ? `Use the ${COLLECTION_NAME} when your list has no match.`
              : 'Browse earlier dates for another pick.'}
          </p>
        )}
        {closest && (
          <p className="card-reason">
            Closest:{' '}
            <TitleWithTail
              title={closest.pick.film.title}
              tail={`, ${isToday ? 'yesterday' : 'the day before'}.`}
              onClick={() => onJumpTo(addDays(selectedDate, closest.delta))}
            />
          </p>
        )}
        {(manageSeen || onEnableCollection || previousMatch) && (
          <div className="card-actions">
            {previousMatch && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onJumpTo(previousMatch)}
              >
                See the pick for{' '}
                {fmtDmy(
                  previousMatch.day,
                  previousMatch.month,
                  previousMatch.year !== selectedDate.year ? previousMatch.year : undefined
                )}
              </button>
            )}
            {manageSeen && (
              <button type="button" className="btn btn-primary" onClick={manageSeen}>
                Manage seen films
              </button>
            )}
            {onEnableCollection && (
              <button
                type="button"
                className={manageSeen || previousMatch ? 'btn' : 'btn btn-primary'}
                onClick={onEnableCollection}
              >
                Include the {COLLECTION_NAME}
              </button>
            )}
          </div>
        )}
        {onEnableCollection && (
          <p className="section-note">
            Enabling the collection applies to future recommendations too.
          </p>
        )}
        <div className="card-links">
          <ShareLinks url={shareUrl} />
        </div>
        {seenStatus}
      </main>
    );
  }

  const [mainFact, ...extraFacts] = facts;
  const meta = [
    localTitle(lead.film.title, lead.film.title_pl, homeRegion),
    lead.film.year ? String(lead.film.year) : null,
    creditByline(lead.film.directors),
    lead.film.type && lead.film.type !== 'movie' ? typeLabel(lead.film.type) : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <main className="card" {...swipeHandlers}>
      {isToday && (
        <div className="ticket-admitted">
          <TicketFace />
        </div>
      )}
      <h1
        tabIndex={-1}
        className="card-title"
        data-size={titleSize(lead.film.title)}
        style={{ '--vt-name': filmTransitionName(lead.film.id) } as React.CSSProperties}
      >
        {lead.film.title}
      </h1>
      {completed && (
        <p className="card-completion" role="status">
          <span>
            {isToday ? 'Today’s film watched. See you tomorrow.' : 'Watched on this day.'}
          </span>
          {onUndoCompleted && (
            <button
              type="button"
              className="card-link"
              onClick={onUndoCompleted}
              aria-label="Undo watching today"
            >
              Undo
            </button>
          )}
        </p>
      )}
      <div className="card-detail">
        <p className={`card-reason ${mainFact?.delta === 0 ? 'is-exact' : ''}`}>
          {mainFact ? (
            <FactText r={mainFact} isToday={isToday} />
          ) : lead.kind === 'wildcard' ? (
            WILDCARD_REASON
          ) : shared ? (
            shareText.sharedFilm
          ) : (
            WILDCARD_REASON
          )}
        </p>
        {source && <p className="card-source">From {source}</p>}
        {extraFacts.map((r) => (
          <p key={factKey(r)} className="card-reason-extra">
            <FactText r={r} isToday={isToday} />
          </p>
        ))}
        {meta.length > 0 && (
          <p className="card-meta">
            <span>{meta.join(' · ')}</span>
          </p>
        )}
        <div className="card-links film-tools">
          {showExtras && onInspect && (
            <button
              type="button"
              className="card-link film-inspect"
              onClick={() => onInspect(lead.film.id)}
            >
              Film details <span aria-hidden="true">→</span>
            </button>
          )}
          <ShareLinks
            key={shareUrl}
            url={shareUrl}
            message={
              isToday
                ? shareText.tonight(lead.film.title)
                : shareText.onDate(longDate(selectedDate), lead.film.title)
            }
          />
          {showExtras && (
            <div className="film-references">
              {cardLinks(lead.film, homeRegion).map((link) => (
                <FilmExternalLink key={link.label} className="card-link" {...link} />
              ))}
            </div>
          )}
        </div>
        {!completed && (onWatchedToday || onSeen) && (
          <div className="card-actions">
            {onWatchedToday && (
              <button
                type="button"
                className="watch-entry watch-entry-primary"
                onClick={onWatchedToday}
                aria-labelledby={`${watchedActionId}-label`}
                aria-describedby={`${watchedActionId}-hint`}
              >
                <span id={`${watchedActionId}-label`}>
                  <span aria-hidden="true">✓ </span>Watched today
                </span>
                <small id={`${watchedActionId}-hint`}>Closes today’s ticket</small>
              </button>
            )}
            {onSeen && (
              <button
                type="button"
                className="watch-entry watch-entry-secondary"
                onClick={onSeen}
                aria-labelledby={`${seenActionId}-label`}
                aria-describedby={`${seenActionId}-hint`}
              >
                <span id={`${seenActionId}-label`}>Already seen</span>
                <small id={`${seenActionId}-hint`}>Skips this pick</small>
              </button>
            )}
          </div>
        )}
        {ticketAction && (
          <div className="card-actions">
            <button type="button" className="btn btn-primary" onClick={ticketAction.onClick}>
              {ticketAction.label}
            </button>
          </div>
        )}
        {seenStatus}
      </div>
    </main>
  );
};

/**
 * The card's shape while its film is still unknown: a title line, a reason
 * line, and the credits line.
 */
export function CardSkeleton() {
  usePageTitle(null);
  return (
    <main className="card" aria-busy="true">
      <span className="skeleton skeleton-title" aria-hidden="true" />
      <div className="card-detail">
        <span className="skeleton skeleton-reason" aria-hidden="true" />
        <span className="skeleton skeleton-reason is-short" aria-hidden="true" />
        <p className="card-meta">
          <span className="skeleton skeleton-meta" aria-hidden="true" />
        </p>
      </div>
    </main>
  );
}
