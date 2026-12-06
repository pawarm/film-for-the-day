import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, type CalDate, fmtDmy, formatIsoDate, todayCalDate } from '../engine/calendar';
import { COLLECTION_NAME } from '../engine/storage';
import { longDate } from '../engine/dateLabels';
import { creditByline } from '../engine/credits';
import { cardLinks } from '../engine/links';
import { nearDayTag, reasonSentence, typeLabel } from '../engine/wording';
import { localTitle, type HomeRegion } from '../engine/region';
import type { PickResult, ScoredReason } from '../engine/types';
import { cardFacts, closestShown, leadOf } from '../cardContent';
import { filmTransitionName, withViewTransition } from '../viewTransition';
import { FilmExternalLink } from './FilmExternalLink';

interface TitleCardProps {
  /** Ranked picks for the selected day, best first; on a day with no film of its own,
   *  a film from the day before can be offered as a suggestion. */
  picks: PickResult[];
  previousMatch?: CalDate | null;
  exhausted?: boolean;
  onManageSeen?: () => void;
  onEnableSample?: () => void;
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
  /** Parts of a shared film still loading: drawn as placeholder lines. */
  pending?: { credits: boolean; facts: boolean };
  /** Permalink for this day and list, naming the film the card leads with. */
  shareUrl: string;
  /** Fact keys for the film on screen, first one leading, once one was promoted. */
  factOrder?: string[];
  /** Keep that order with the list, day, and film, so leaving the card can restore it. */
  onFactOrder?: (order: string[]) => void;
  onShiftDay: (delta: number) => void;
  onJumpTo: (date: CalDate) => void;
  onInspect?: (id: string) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.left = '-9999px';
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(field);
      return ok;
    } catch {
      return false;
    }
  }
}

/** True when this browser can hand the link to the system share sheet. */
function canNativeShare(data: ShareData): boolean {
  if (typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return true;
  try {
    return navigator.canShare(data);
  } catch {
    return false;
  }
}

/** The sheet was closed without sending. That is not a failed share. */
function shareDismissed(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError';
}

/** Copy link, and Share on browsers that open the system share sheet. */
function ShareLinks({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const canShare = canNativeShare({ title, url });

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    },
    []
  );

  const markCopied = () => {
    setCopyFailed(false);
    setCopied(true);
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimer.current = null;
    }, 2000);
  };

  const markFailed = () => {
    if (copiedTimer.current !== null) {
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = null;
    }
    setCopied(false);
    setCopyFailed(true);
  };

  const copy = async () => {
    if (await copyText(url)) markCopied();
    else markFailed();
  };

  const share = async () => {
    if (typeof navigator.share !== 'function') {
      await copy();
      return;
    }
    try {
      await navigator.share({ title, url });
    } catch (err) {
      if (shareDismissed(err)) return;
      await copy();
    }
  };

  return (
    <>
      {canShare && (
        <button type="button" className="card-link is-share" onClick={() => void share()}>
          Share
        </button>
      )}
      <button type="button" className="card-link" onClick={() => void copy()} aria-live="polite">
        {copied ? 'Copied' : 'Copy link'}
      </button>
      {copyFailed && (
        <span className="card-copy-note" role="status">
          Couldn't copy
          <input
            aria-label="Film link"
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
          />
        </span>
      )}
    </>
  );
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

/** A CSS-safe name per fact; people's names may hold any characters, so hash the key. */
function factTransitionName(key: string): string {
  let h = 5381;
  for (let i = 0; i < key.length; i++) {
    h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  }
  return `fact-${h.toString(36)}`;
}

/** Moves `list[index]` to the front and the front item into its slot. */
function tradeWithFirst<T>(list: T[], index: number): T[] {
  const next = [...list];
  [next[0], next[index]] = [next[index], next[0]];
  return next;
}

function inOrder<T>(items: T[], keyOf: (item: T) => string, order: string[] | undefined): T[] {
  if (!order) return items;
  const byKey = new Map(items.map((item) => [keyOf(item), item]));
  const known = order.flatMap((key) => byKey.get(key) ?? []);
  return [...known, ...items.filter((item) => !order.includes(keyOf(item)))];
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
  onEnableSample,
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
  pending,
  shareUrl,
  factOrder,
  onFactOrder,
  onShiftDay,
  onJumpTo,
  onInspect,
}) => {
  // Used only when the card is shown on its own. The app keeps the order outside,
  // so leaving for the list and coming back, or hiding details, restores it.
  const [localOrders, setLocalOrders] = useState<Record<string, string[]>>({});
  // What led before the last swap; it shrinks back into a link instead of fading.
  const [outgoingFact, setOutgoingFact] = useState<string | null>(null);
  const mainFactRef = useRef<HTMLParagraphElement>(null);
  const pendingFactFocus = useRef<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const lead = useMemo(() => leadOf(picks), [picks]);
  usePageTitle(lead?.film.title);
  const remembered = onFactOrder ? factOrder : lead ? localOrders[lead.film.id] : undefined;

  const allFacts = useMemo(
    () => (lead ? inOrder(cardFacts(lead.reasons, lead.film), factKey, remembered) : []),
    [lead, remembered]
  );
  const facts = showExtras ? allFacts : allFacts.slice(0, 1);
  const mainFactKey = facts[0] ? factKey(facts[0]) : null;

  useLayoutEffect(() => {
    if (!mainFactKey || pendingFactFocus.current !== mainFactKey) return;
    pendingFactFocus.current = null;
    mainFactRef.current?.focus({ preventScroll: true });
  }, [mainFactKey]);

  /** The chosen fact leads; the leading one takes its line. */
  const swapFact = (key: string, focusPromotedFact: boolean) => {
    if (!lead) return;
    const keys = allFacts.map(factKey);
    const index = keys.indexOf(key);
    if (index <= 0) return;
    const swapped = tradeWithFirst(keys, index);
    withViewTransition('fact', () => {
      pendingFactFocus.current = focusPromotedFact ? key : null;
      if (onFactOrder) onFactOrder(swapped);
      else setLocalOrders((prev) => ({ ...prev, [lead.film.id]: swapped }));
      setOutgoingFact(swapped[index]);
    });
  };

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
            {onEnableSample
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
        {(manageSeen || onEnableSample || previousMatch) && (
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
            {onEnableSample && (
              <button
                type="button"
                className={manageSeen || previousMatch ? 'btn' : 'btn btn-primary'}
                onClick={onEnableSample}
              >
                Include the {COLLECTION_NAME}
              </button>
            )}
          </div>
        )}
        {onEnableSample && (
          <p className="section-note">
            Enabling the collection applies to future recommendations too.
          </p>
        )}
        <div className="card-links">
          <ShareLinks url={shareUrl} title={pageTitle(null)} />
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

  const factStyle = (r: ScoredReason) =>
    ({ '--vt-name': factTransitionName(factKey(r)) }) as React.CSSProperties;

  return (
    <main
      className="card"
      aria-busy={pending?.facts || pending?.credits || undefined}
      {...swipeHandlers}
    >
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
          <span>Today’s film watched. See you tomorrow.</span>
          <button
            type="button"
            className="card-link"
            onClick={onUndoCompleted}
            aria-label="Undo watching today"
          >
            Undo
          </button>
        </p>
      )}
      <div className="card-detail">
        <p
          ref={mainFactRef}
          tabIndex={-1}
          className={`card-reason card-fact ${mainFact.delta === 0 ? 'is-exact' : ''}`}
          style={factStyle(mainFact)}
        >
          <FactText r={mainFact} isToday={isToday} />
        </p>
        {source && <p className="card-source">From {source}</p>}
        {extraFacts.map((r) => {
          const key = factKey(r);
          return (
            <button
              key={key}
              className={`card-reason-extra card-fact ${key === outgoingFact ? 'was-main' : ''}`}
              style={factStyle(r)}
              onClick={(event) => swapFact(key, event.detail === 0)}
            >
              <FactText r={r} isToday={isToday} />
            </button>
          );
        })}
        {pending?.facts && showExtras && (
          <span className="skeleton skeleton-fact" aria-hidden="true" />
        )}

        {(meta.length > 0 || pending?.credits) && (
          <p className="card-meta">
            {meta.length > 0 && <span>{meta.join(' · ')}</span>}
            {pending?.credits && <span className="skeleton skeleton-meta" aria-hidden="true" />}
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
          <ShareLinks key={shareUrl} url={shareUrl} title={pageTitle(lead.film.title)} />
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
              <button type="button" className="watch-entry" onClick={onWatchedToday}>
                <span aria-hidden="true">✓</span> Watched today
              </button>
            )}
            {onSeen && (
              <button type="button" className="watch-entry" onClick={onSeen}>
                Seen before · skip <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        )}
        {seenStatus}
      </div>
    </main>
  );
};

/** The film stays out of the DOM and browser title until the reveal. */
export const DailyReveal: React.FC<{ date: CalDate; onReveal: () => void }> = ({
  date,
  onReveal,
}) => {
  usePageTitle(null);
  return (
    <main className="card daily-reveal">
      <h1 className="daily-reveal-date">
        <time dateTime={formatIsoDate(date)}>{longDate(date)}</time>
      </h1>
      <button type="button" className="btn btn-primary daily-reveal-button" onClick={onReveal}>
        Reveal today’s film
      </button>
    </main>
  );
};

/**
 * The card's shape while its film is still unknown: a title line, a reason
 * line, and the credits line. A shared film fills the title and year in as
 * they arrive.
 */
export const CardSkeleton: React.FC<{ title?: string | null; year?: number | null }> = ({
  title,
  year,
}) => {
  usePageTitle(title);
  return (
    <main className="card" aria-busy="true">
      {title ? (
        <h1 className="card-title" data-size={titleSize(title)}>
          {title}
        </h1>
      ) : (
        <span className="skeleton skeleton-title" aria-hidden="true" />
      )}
      <div className="card-detail">
        <span className="skeleton skeleton-reason" aria-hidden="true" />
        <span className="skeleton skeleton-reason is-short" aria-hidden="true" />
        <p className="card-meta">
          {year ? <span>{year}</span> : null}
          <span className="skeleton skeleton-meta" aria-hidden="true" />
        </p>
      </div>
    </main>
  );
};
