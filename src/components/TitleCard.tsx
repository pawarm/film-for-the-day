import React, { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, type CalDate, fmtDmy, weekdayMon0, WEEKDAYS } from '../engine/calendar';
import type { NextMatch } from '../engine/pick';
import { creditByline } from '../engine/credits';
import { cardLinks } from '../engine/links';
import { nearDayTag, reasonSentence, typeLabel } from '../engine/wording';
import { localTitle, type HomeRegion } from '../engine/region';
import type { PickResult, ScoredReason } from '../engine/types';
import { cardFacts, closestPick, leadOf } from '../cardContent';
import { withViewTransition } from '../viewTransition';

interface TitleCardProps {
  /** Ranked picks for the selected day, best first; on a day with no film of its own,
   *  films from the day before or after, offered as a suggestion. */
  picks: PickResult[];
  /** The next day with a match; only looked up when nothing is on or next to the day. */
  next: NextMatch | null;
  /** One film from the sample with a primary reason on this day. */
  sampleSuggestion?: PickResult | null;
  selectedDate: CalDate;
  isToday: boolean;
  /** When false, the card keeps the film, its main fact, and the year and director. */
  showExtras: boolean;
  homeRegion: HomeRegion;
  /** Parts of a shared film still loading: drawn as placeholder lines. */
  pending?: { credits: boolean; facts: boolean };
  /** Permalink for this day and list, naming the film the card leads with. */
  shareUrl: string;
  onShiftDay: (delta: number) => void;
  onJumpTo: (date: CalDate) => void;
  /** A vertical flick: down is positive. Cycles the day's other films. */
  onShiftVertical?: (delta: number) => void;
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
        </span>
      )}
    </>
  );
}

const SWIPE_MIN_PX = 60;
const SWIPE_FLICK_MS = 500;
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

/** The headline, named so a swap replaces the words instead of dissolving them. */
function transitionName(id: string): string {
  return `film-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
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

function longDate(d: CalDate, withYear: boolean): string {
  return `${WEEKDAYS[weekdayMon0(d)]} ${fmtDmy(d.day, d.month, withYear ? d.year : null)}`;
}

/** Where a film from the next day over sits: "tomorrow", or "the day before" off today. */
function nextDayWord(delta: number, isToday: boolean): string {
  if (isToday) return delta < 0 ? 'yesterday' : 'tomorrow';
  return delta < 0 ? 'the day before' : 'the day after';
}

/**
 * The film title, with `tail` glued to its last word. The pair is one unit, so
 * a wrap breaks before that word instead of leaving the comma at the start of
 * the next line.
 */
function TitleWithTail({ title, tail, onClick }: { title: string; tail: string; onClick: () => void }) {
  const trimmed = title.trim();
  const split = trimmed.lastIndexOf(' ');
  const head = split === -1 ? '' : trimmed.slice(0, split);
  const last = split === -1 ? trimmed : trimmed.slice(split + 1);
  return (
    <button type="button" className="card-link is-accent" onClick={onClick}>
      {head ? (
        <>
          <span className="card-link-label">{head}</span>{' '}
        </>
      ) : null}
      <span className="card-reason-unit">
        <span className="card-link-label">
          {last}
          {tail.startsWith(',') ? ',' : ''}
        </span>
        <span className="card-reason-aside">{tail.startsWith(',') ? tail.slice(1) : tail}</span>
      </span>
    </button>
  );
}

function SampleSuggestion({ pick, isToday, homeRegion }: {
  pick: PickResult;
  isToday: boolean;
  homeRegion: HomeRegion;
}) {
  const [fact] = cardFacts(pick.reasons, pick.film);
  if (!fact) return null;
  const [imdb] = cardLinks(pick.film, homeRegion);
  return (
    <section className="sample-suggestion" aria-labelledby="sample-suggestion-heading">
      <h2 id="sample-suggestion-heading">From the sample list</h2>
      <a
        className="card-link"
        href={imdb.href}
        aria-label={`${pick.film.title} on IMDb`}
        target="_blank"
        rel="noreferrer"
      >
        {pick.film.title} <span aria-hidden="true">↗</span>
      </a>
      <p><FactText r={fact} isToday={isToday} /></p>
    </section>
  );
}

export const TitleCard: React.FC<TitleCardProps> = ({
  picks,
  next,
  sampleSuggestion,
  selectedDate,
  isToday,
  showExtras,
  homeRegion,
  pending,
  shareUrl,
  onShiftDay,
  onJumpTo,
  onShiftVertical,
}) => {
  // Per film, fact keys in display order once the user has swapped; the first leads.
  const [factOrders, setFactOrders] = useState<Record<string, string[]>>({});
  // What led before the last swap; it shrinks back into a link instead of fading.
  const [outgoingFact, setOutgoingFact] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number; at: number } | null>(null);

  const lead = useMemo(() => leadOf(picks), [picks]);
  usePageTitle(lead?.film.title);

  const allFacts = useMemo(
    () =>
      lead
        ? inOrder(cardFacts(lead.reasons, lead.film), factKey, factOrders[lead.film.id])
        : [],
    [lead, factOrders]
  );
  const facts = showExtras ? allFacts : allFacts.slice(0, 1);

  /** The chosen fact leads; the leading one takes its line. */
  const swapFact = (key: string) => {
    if (!lead) return;
    const keys = allFacts.map(factKey);
    const index = keys.indexOf(key);
    if (index <= 0) return;
    const swapped = tradeWithFirst(keys, index);
    withViewTransition('fact', () => {
      setFactOrders((prev) => ({ ...prev, [lead.film.id]: swapped }));
      setOutgoingFact(swapped[index]);
    });
  };

  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touchStart.current = e.touches.length === 1
        ? { x: t.clientX, y: t.clientY, at: Date.now() }
        : null;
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
      if (
        onShiftVertical &&
        Date.now() - start.at <= SWIPE_FLICK_MS &&
        Math.abs(dy) >= SWIPE_MIN_PX &&
        Math.abs(dy) > 2 * Math.abs(dx)
      ) {
        onShiftVertical(dy > 0 ? 1 : -1);
      }
    },
  };

  if (!lead) {
    const closest = closestPick(picks);
    return (
      <main className="card" {...swipeHandlers}>
        <h1 className="card-title is-empty" data-size="sm">
          {isToday ? 'No match today.' : `No match for ${fmtDmy(selectedDate.day, selectedDate.month)}.`}
        </h1>
        {closest ? (
          <p className="card-reason">
            Closest:{' '}
            <TitleWithTail
              title={closest.pick.film.title}
              tail={`, ${nextDayWord(closest.delta, isToday)}.`}
              onClick={() => onJumpTo(addDays(selectedDate, closest.delta))}
            />
          </p>
        ) : next ? (
          <p className="card-reason">
            Next:{' '}
            <button type="button" className="card-link is-accent" onClick={() => onJumpTo(next.date)}>
              {next.pick.film.title}
            </button>{' '}
            on {longDate(next.date, next.date.year !== selectedDate.year)},{' '}
            {isToday ? `in ${next.daysAhead} days` : `${next.daysAhead} days later`}.
          </p>
        ) : (
          <p className="card-reason">This list has no dates in the coming year.</p>
        )}
        {sampleSuggestion && (
          <SampleSuggestion pick={sampleSuggestion} isToday={isToday} homeRegion={homeRegion} />
        )}
        <div className="card-links">
          <ShareLinks url={shareUrl} title={pageTitle(null)} />
        </div>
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
    <main className="card" aria-busy={pending?.facts || pending?.credits || undefined} {...swipeHandlers}>
      <h1
        className="card-title"
        data-size={titleSize(lead.film.title)}
        style={{ viewTransitionName: transitionName(lead.film.id) }}
      >
        {lead.film.title}
      </h1>
      <div className="card-detail">
        <p
          className={`card-reason card-fact ${mainFact.delta === 0 ? 'is-exact' : ''}`}
          style={factStyle(mainFact)}
        >
          <FactText r={mainFact} isToday={isToday} />
        </p>
        {extraFacts.map((r) => {
          const key = factKey(r);
          return (
            <button
              key={key}
              className={`card-reason-extra card-fact ${key === outgoingFact ? 'was-main' : ''}`}
              style={factStyle(r)}
              onClick={() => swapFact(key)}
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
        {showExtras && (
          <div className="card-links">
            {cardLinks(lead.film, homeRegion).map((link) => (
              <a
                key={link.label}
                className="card-link"
                href={link.href}
                target="_blank"
                rel="noreferrer"
              >
                {link.label} ↗
              </a>
            ))}
            <ShareLinks url={shareUrl} title={pageTitle(lead.film.title)} />
          </div>
        )}
      </div>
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
