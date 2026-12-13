import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  addDays,
  type CalDate,
  diffDays,
  oldestBrowseDate,
  formatIsoDate,
  weekdayMon0,
  WEEKDAYS,
} from '../engine/calendar';
import { dayButtonLabel } from '../engine/dateLabels';

interface DayStripProps {
  selectedDate: CalDate;
  today: CalDate;
  /** Shown while the selected day is not today. */
  active: boolean;
  showOnPhone: boolean;
  /** Left out while the list is loading, when no day can be said to have a film or not. */
  hasMatch?: (d: CalDate) => boolean;
  onSelect: (d: CalDate) => void;
}

/** Days rendered on each side of the selected day; the edges fade out. */
const SPAN = 10;
const SLIDE_MS = 240;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const NARROW_QUERY = '(max-width: 30rem)';

function useNarrow() {
  const [narrow, setNarrow] = useState(() => {
    try {
      return window.matchMedia(NARROW_QUERY).matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(mq.matches);
    if (typeof mq.addEventListener !== 'function') return;
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

export const DayStrip: React.FC<DayStripProps> = ({
  selectedDate,
  today,
  active,
  showOnPhone,
  hasMatch,
  onSelect,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const previousDate = useRef(selectedDate);
  const narrow = useNarrow();
  const shown = active && (showOnPhone || !narrow);

  // The selected day always sits in the centre, so the row slides under it.
  useLayoutEffect(() => {
    const moved = diffDays(selectedDate, previousDate.current);
    previousDate.current = selectedDate;
    const row = rowRef.current;
    if (!row || moved === 0 || typeof row.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cellWidth = row.firstElementChild?.getBoundingClientRect().width ?? 0;
    const shift = Math.max(-SPAN, Math.min(SPAN, moved)) * cellWidth;
    const motion = row.animate(
      [{ transform: `translateX(${shift}px)` }, { transform: 'translateX(0)' }],
      { duration: SLIDE_MS, easing: SLIDE_EASING }
    );
    return () => motion.cancel();
  }, [selectedDate]);

  const todayIso = formatIsoDate(today);
  const days: CalDate[] = [];
  const lastOffset = Math.min(SPAN, diffDays(today, selectedDate));
  const firstOffset = Math.max(-SPAN, diffDays(oldestBrowseDate(today), selectedDate));
  for (let offset = firstOffset; offset <= lastOffset; offset++) {
    days.push(addDays(selectedDate, offset));
  }

  return (
    <div className={`day-strip ${shown ? 'is-active' : ''}`} inert={!shown}>
      <div
        className="day-strip-track"
        style={{ '--strip-center': -firstOffset + 0.5 } as React.CSSProperties}
      >
        <div className="day-strip-row" ref={rowRef}>
          {days.map((d, i) => {
            const iso = formatIsoDate(d);
            const isSelected = i === -firstOffset;
            const isToday = iso === todayIso;
            const weekday = WEEKDAYS[weekdayMon0(d)];
            const film = hasMatch?.(d);
            return (
              <button
                key={iso}
                type="button"
                className={`strip-day ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                onClick={() => onSelect(d)}
                tabIndex={isSelected ? 0 : -1}
                aria-label={dayButtonLabel(d, { isToday, hasFilm: film })}
                aria-current={isSelected ? 'date' : undefined}
              >
                <span className="strip-day-body">
                  <span className="strip-weekday">{isToday ? 'Today' : weekday.slice(0, 3)}</span>
                  <span className="strip-num">{d.day}</span>
                  <span className={`strip-dot ${film ? 'is-on' : ''}`} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
