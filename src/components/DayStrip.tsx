import React, { useLayoutEffect, useRef } from 'react';
import {
  addDays,
  type CalDate,
  diffDays,
  fmtDmy,
  formatIsoDate,
  weekdayMon0,
  WEEKDAYS,
} from '../engine/calendar';

interface DayStripProps {
  selectedDate: CalDate;
  today: CalDate;
  /** Shown only while the selected day is not today. */
  active: boolean;
  hasMatch: (d: CalDate) => boolean;
  onSelect: (d: CalDate) => void;
}

/** Days rendered on each side of the selected day; the edges fade out. */
const SPAN = 10;
const SLIDE_MS = 320;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export const DayStrip: React.FC<DayStripProps> = ({
  selectedDate,
  today,
  active,
  hasMatch,
  onSelect,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const previousDate = useRef(selectedDate);

  // The selected day always sits in the centre, so the row slides under it.
  useLayoutEffect(() => {
    const moved = diffDays(selectedDate, previousDate.current);
    previousDate.current = selectedDate;
    const row = rowRef.current;
    if (!row || moved === 0 || typeof row.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cellWidth = row.firstElementChild?.getBoundingClientRect().width ?? 0;
    const shift = Math.max(-SPAN, Math.min(SPAN, moved)) * cellWidth;
    row.animate(
      [{ transform: `translateX(${shift}px)` }, { transform: 'translateX(0)' }],
      { duration: SLIDE_MS, easing: SLIDE_EASING }
    );
  }, [selectedDate]);

  const todayIso = formatIsoDate(today);
  const days: CalDate[] = [];
  for (let offset = -SPAN; offset <= SPAN; offset++) {
    days.push(addDays(selectedDate, offset));
  }

  return (
    <div className={`day-strip ${active ? 'is-active' : ''}`} inert={!active}>
      <div className="day-strip-track">
        <div className="day-strip-row" ref={rowRef}>
          {days.map((d, i) => {
            const iso = formatIsoDate(d);
            const isSelected = i === SPAN;
            const isToday = iso === todayIso;
            const weekday = WEEKDAYS[weekdayMon0(d)];
            return (
              <button
                key={iso}
                className={`strip-day ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                onClick={() => onSelect(d)}
                aria-label={`${weekday} ${fmtDmy(d.day, d.month, d.year)}${isToday ? ', today' : ''}`}
                aria-current={isSelected ? 'date' : undefined}
              >
                <span className="strip-day-body">
                  <span className="strip-weekday">{isToday ? 'Today' : weekday.slice(0, 3)}</span>
                  <span className="strip-num">{d.day}</span>
                  <span className={`strip-dot ${hasMatch(d) ? 'is-on' : ''}`} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
