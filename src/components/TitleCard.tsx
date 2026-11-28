import React, { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, type CalDate, fmtDmy, weekdayMon0, WEEKDAYS } from '../engine/calendar';
import type { NextMatch } from '../engine/pick';
import { displayReasons, nearDayTag, reasonSentence, typeLabel } from '../engine/wording';
import { localTitle, type HomeRegion } from '../engine/region';
import type { PickResult, ScoredReason } from '../engine/types';
import { closestPick, dayFilms, MAX_FACTS, MAX_FILMS } from '../cardContent';
import { withViewTransition } from '../viewTransition';

interface TitleCardProps {
  /** Ranked picks for the selected day, best first; on a day with no film of its own,
   *  films from the day before or after, offered as a suggestion. */
  picks: PickResult[];
  /** The next day with a match; only looked up when nothing is on or next to the day. */
  next: NextMatch | null;
  selectedDate: CalDate;
  isToday: boolean;
  /** When false, only the headline film and its main fact are shown. */
  showExtras: boolean;
  homeRegion: HomeRegion;
  /** A film to lead with if it's among the day's picks: the one a link was copied from. */
  leadFilm?: string | null;
  /** Parts of a shared film still loading: drawn as placeholder lines. */
  pending?: { credits: boolean; facts: boolean };
  /** Permalink for this day and list, naming the film the card leads with. */
  shareUrl: (filmId: string | null) => string;
  onShiftDay: (delta: number) => void;
  onJumpTo: (date: CalDate) => void;
  onInspect: (id: string) => void;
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

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    },
    []
  );

  const copy = async () => {
    const ok = await copyText(url);
    if (!ok) return;
    setCopied(true);
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimer.current = null;
    }, 2000);
  };

  return (
    <button
      className="card-link"
      onClick={() => void copy()}
      aria-live="polite"
    >
      {copied ? 'Copied' : 'Copy link'}
    </button>
  );
}

const SWIPE_MIN_PX = 60;
const PAGE_TITLE = 'Film for the Day';

/** The browser tab: the film on the card, then the site name. */
function usePageTitle(filmTitle: string | null | undefined) {
  useEffect(() => {
    const name = filmTitle?.trim();
    document.title = name ? `${name} — ${PAGE_TITLE}` : PAGE_TITLE;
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

/** Shared by a film's headline and its "Or" link, so the browser animates one into the other. */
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

export const TitleCard: React.FC<TitleCardProps> = ({
  picks,
  next,
  selectedDate,
  isToday,
  showExtras,
  homeRegion,
  leadFilm = null,
  pending,
  shareUrl,
  onShiftDay,
  onJumpTo,
  onInspect,
}) => {
  // Film ids in display order once the user has swapped; the first is the headline.
  // A link's film starts in front, as it was when the link was copied.
  const [filmOrder, setFilmOrder] = useState<string[] | undefined>(() => {
    const ids = dayFilms(picks).slice(0, MAX_FILMS).map((p) => p.film.id);
    const index = leadFilm ? ids.indexOf(leadFilm) : -1;
    return index > 0 ? tradeWithFirst(ids, index) : undefined;
  });
  // Per film, fact keys in display order once the user has swapped; the first leads.
  const [factOrders, setFactOrders] = useState<Record<string, string[]>>({});
  // What led before the last swap; it shrinks back into a link instead of fading.
  const [outgoingFilm, setOutgoingFilm] = useState<string | null>(null);
  const [outgoingFact, setOutgoingFact] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const films = useMemo(
    () => inOrder(dayFilms(picks).slice(0, MAX_FILMS), (p) => p.film.id, filmOrder),
    [picks, filmOrder]
  );
  const lead = films[0] || null;
  const others = showExtras ? films.slice(1) : [];
  usePageTitle(lead?.film.title);

  const allFacts = useMemo(
    () =>
      lead
        ? inOrder(displayReasons(lead.reasons).slice(0, MAX_FACTS), factKey, factOrders[lead.film.id])
        : [],
    [lead, factOrders]
  );
  const facts = showExtras ? allFacts : allFacts.slice(0, 1);

  /** Trade places: the chosen film becomes the headline, the headline takes its slot. */
  const swapFilm = (id: string) => {
    const index = films.findIndex((p) => p.film.id === id);
    if (index <= 0) return;
    const ids = tradeWithFirst(
      films.map((p) => p.film.id),
      index
    );
    withViewTransition('film', () => {
      setFilmOrder(ids);
      setOutgoingFilm(ids[index]);
    });
  };

  /** The same for facts: the chosen fact leads, the leading one takes its line. */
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
      touchStart.current = { x: t.clientX, y: t.clientY };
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
      }
    },
  };

  if (!lead) {
    const closest = closestPick(picks);
    return (
      <main className="card" {...swipeHandlers}>
        <h1 className="card-title is-empty" data-size="lg">
          {isToday ? 'Nothing today.' : 'Nothing on this day.'}
        </h1>
        {closest ? (
          <p className="card-reason">
            Closest:{' '}
            <button
              className="card-link is-accent"
              onClick={() => onJumpTo(addDays(selectedDate, closest.delta))}
            >
              {closest.pick.film.title}
            </button>
            , {nextDayWord(closest.delta, isToday)}.
          </p>
        ) : next ? (
          <p className="card-reason">
            Next:{' '}
            <button className="card-link is-accent" onClick={() => onJumpTo(next.date)}>
              {next.pick.film.title}
            </button>{' '}
            on {longDate(next.date, next.date.year !== selectedDate.year)},{' '}
            {isToday ? `in ${next.daysAhead} days` : `${next.daysAhead} days later`}.
          </p>
        ) : (
          <p className="card-reason">This list has no dates in the coming year.</p>
        )}
        <p className="card-meta">
          <CopyLink url={shareUrl(null)} />
        </p>
      </main>
    );
  }

  const [mainFact, ...extraFacts] = facts;
  const meta = [
    localTitle(lead.film.title, lead.film.title_pl, homeRegion),
    lead.film.year ? String(lead.film.year) : null,
    lead.film.directors?.slice(0, 2).join(', ') || null,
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

        <p className="card-meta">
          {meta.length > 0 && <span>{meta.join(' · ')}</span>}
          {pending?.credits && <span className="skeleton skeleton-meta" aria-hidden="true" />}
          <button className="card-link" onClick={() => onInspect(lead.film.id)}>
            All dates
          </button>
          <a
            className="card-link"
            href={`https://www.imdb.com/title/${lead.film.id}/`}
            target="_blank"
            rel="noreferrer"
          >
            IMDb ↗
          </a>
          <CopyLink url={shareUrl(lead.film.id)} />
        </p>
      </div>

      {others.length > 0 && (
        <p className="card-others">
          <span className="card-others-label">Or</span>
          {others.map((p) => (
            <button
              key={p.film.id}
              className={`card-link ${p.film.id === outgoingFilm ? 'was-headline' : ''}`}
              style={{ viewTransitionName: transitionName(p.film.id) }}
              onClick={() => swapFilm(p.film.id)}
            >
              {p.film.title}
            </button>
          ))}
        </p>
      )}
    </main>
  );
};

/**
 * A shared film's card before it has anything for the day: its title once
 * known, and placeholder lines where the reason and credits will go.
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
