import React, { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  displayReasons,
  fmtDmy,
  reasonSentence,
  typeLabel,
  WEEKDAYS,
  weekdayMon0,
} from '../engine/pick';
import type { CalDate, NextMatch } from '../engine/pick';
import type { PickResult } from '../engine/types';

interface TitleCardProps {
  /** Ranked picks for the selected day, best first. */
  picks: PickResult[];
  /** The next day with a match; only looked up when `picks` is empty. */
  next: NextMatch | null;
  selectedDate: CalDate;
  isToday: boolean;
  onShiftDay: (delta: number) => void;
  onJumpTo: (date: CalDate) => void;
  onInspect: (id: string) => void;
}

const OTHERS_SHOWN = 6;
const EXTRA_REASONS_SHOWN = 2;
const SWIPE_MIN_PX = 60;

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

function longDate(d: CalDate, withYear: boolean): string {
  return `${WEEKDAYS[weekdayMon0(d)]} ${fmtDmy(d.day, d.month, withYear ? d.year : null)}`;
}

export const TitleCard: React.FC<TitleCardProps> = ({
  picks,
  next,
  selectedDate,
  isToday,
  onShiftDay,
  onJumpTo,
  onInspect,
}) => {
  // Film ids in display order, once the user has swapped; the first is the headline.
  const [order, setOrder] = useState<string[] | null>(null);
  // The film that was the headline before the last swap; the animation treats it differently.
  const [outgoingId, setOutgoingId] = useState<string | null>(null);
  const [showAllOthers, setShowAllOthers] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const ordered = useMemo(() => {
    if (!order) return picks;
    const byId = new Map(picks.map((p) => [p.id, p]));
    const known = order.flatMap((id) => byId.get(id) ?? []);
    return [...known, ...picks.filter((p) => !order.includes(p.id))];
  }, [picks, order]);

  const lead = ordered[0] || null;
  const others = ordered.slice(1);
  const shownOthers = showAllOthers ? others : others.slice(0, OTHERS_SHOWN);
  const hiddenOthers = others.length - shownOthers.length;

  /** Trade places: the chosen film becomes the headline, the headline takes its slot. */
  const swapWithLead = (id: string) => {
    const ids = ordered.map((p) => p.id);
    const index = ids.indexOf(id);
    if (index <= 0) return;
    [ids[0], ids[index]] = [ids[index], ids[0]];
    const apply = () => {
      setOrder(ids);
      setOutgoingId(ids[index]);
    };

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || typeof document.startViewTransition !== 'function') {
      apply();
      return;
    }
    document.startViewTransition(() => flushSync(apply));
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
    return (
      <main className="card" {...swipeHandlers}>
        <h1 className="card-title is-empty" data-size="lg">
          {isToday ? 'Nothing today.' : 'Nothing on this day.'}
        </h1>
        {next ? (
          <p className="card-reason">
            Next:{' '}
            <button className="card-link is-accent" onClick={() => onJumpTo(next.date)}>
              {next.pick.title}
            </button>{' '}
            on {longDate(next.date, next.date.year !== selectedDate.year)},{' '}
            {isToday ? `in ${next.daysAhead} days` : `${next.daysAhead} days later`}.
          </p>
        ) : (
          <p className="card-reason">This list has no dates in the coming year.</p>
        )}
      </main>
    );
  }

  const [mainReason, ...extraReasons] = displayReasons(lead.reasons);
  const meta = [
    lead.title_pl && lead.title_pl !== lead.title ? lead.title_pl : null,
    lead.year ? String(lead.year) : null,
    lead.directors.slice(0, 2).join(', ') || null,
    lead.type && lead.type !== 'movie' ? typeLabel(lead.type) : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <main className="card" {...swipeHandlers}>
      <h1
        className="card-title"
        data-size={titleSize(lead.title)}
        style={{ viewTransitionName: transitionName(lead.id) }}
      >
        {lead.title}
      </h1>
      <div className="card-detail">
        <p className={`card-reason ${mainReason.delta === 0 ? 'is-exact' : ''}`}>
          {reasonSentence(mainReason, { isToday })}
        </p>
        {extraReasons.slice(0, EXTRA_REASONS_SHOWN).map((r, i) => (
          <p key={`${r.kind}-${r.date}-${i}`} className="card-reason-extra">
            {reasonSentence(r, { isToday })}
          </p>
        ))}

        <p className="card-meta">
          {meta.length > 0 && <span>{meta.join(' · ')}</span>}
          <button className="card-link" onClick={() => onInspect(lead.id)}>
            All dates
          </button>
          <a
            className="card-link"
            href={`https://www.imdb.com/title/${lead.id}/`}
            target="_blank"
            rel="noreferrer"
          >
            IMDb ↗
          </a>
        </p>
      </div>

      {others.length > 0 && (
        <p className="card-others">
          <span className="card-others-label">Or</span>
          {shownOthers.map((p) => (
            <button
              key={p.id}
              className={`card-link ${p.id === outgoingId ? 'was-headline' : ''}`}
              style={{ viewTransitionName: transitionName(p.id) }}
              onClick={() => swapWithLead(p.id)}
            >
              {p.title}
            </button>
          ))}
          {hiddenOthers > 0 && (
            <button className="card-link is-dim" onClick={() => setShowAllOthers(true)}>
              and {hiddenOthers} more
            </button>
          )}
        </p>
      )}
    </main>
  );
};
