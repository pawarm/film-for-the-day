import React, { useEffect, useId, useRef, useState } from 'react';
import {
  addDays,
  type CalDate,
  daysInMonth,
  diffDays,
  fmtDmy,
  formatIsoDate,
  MONTHS,
  weekdayMon0,
  WEEKDAYS,
} from '../engine/calendar';
import { shortDayMonth } from '../engine/dateLabels';
import { listenForMenuDismiss } from './menuDismiss';

function shortDate(d: CalDate): string {
  const weekday = WEEKDAYS[weekdayMon0(d)].slice(0, 3);
  return `${weekday} ${d.day} ${MONTHS[d.month].slice(0, 3)} ${d.year}`;
}

function sameDay(a: CalDate, b: CalDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** The same day in another month, clamped when that month is shorter. */
function shiftMonth(d: CalDate, delta: number): CalDate {
  const moved = new Date(Date.UTC(d.year, d.month - 1 + delta, 1));
  const year = moved.getUTCFullYear();
  const month = moved.getUTCMonth() + 1;
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) };
}

/** Six weeks, Monday first, with the days that spill in from the months beside. */
function monthCells(cursor: CalDate): CalDate[] {
  const first = { year: cursor.year, month: cursor.month, day: 1 };
  const start = addDays(first, -weekdayMon0(first));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

interface DateSwitchProps {
  selectedDate: CalDate;
  today: CalDate;
  onPickDate: (date: CalDate) => void;
  /** Days that have a film, marked the same way as the day strip. */
  hasMatch?: (date: CalDate) => boolean;
}

/**
 * The day in the top bar. Opening it shows a month in the page's own type,
 * rather than the browser's calendar.
 */
export const DateSwitch: React.FC<DateSwitchProps> = ({
  selectedDate,
  today,
  onPickDate,
  hasMatch,
}) => {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(selectedDate);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const canAdvanceMonth = diffDays({ ...shiftMonth(cursor, 1), day: 1 }, today) <= 0;
  const throughToday = (date: CalDate) => (diffDays(date, today) > 0 ? today : date);

  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    if (!root) return;
    const stop = listenForMenuDismiss(root, () => setOpen(false));
    root.querySelector<HTMLElement>(`[data-iso="${formatIsoDate(cursor)}"]`)?.focus();
    return stop;
  }, [open, cursor]);

  const choose = (date: CalDate) => {
    if (diffDays(date, today) > 0) return;
    onPickDate(date);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openMenu = () => {
    setCursor(selectedDate);
    setOpen(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        openMenu();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    const step =
      e.key === 'ArrowLeft'
        ? -1
        : e.key === 'ArrowRight'
          ? 1
          : e.key === 'ArrowUp'
            ? -7
            : e.key === 'ArrowDown'
              ? 7
              : 0;
    if (step !== 0) {
      e.preventDefault();
      e.stopPropagation();
      setCursor((current) => throughToday(addDays(current, step)));
    }
  };

  const cells = monthCells(cursor);
  const weeks = [0, 1, 2, 3, 4, 5].map((week) => cells.slice(week * 7, week * 7 + 7));

  return (
    <div className="date-switch" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        className={`text-btn is-strong ${open ? 'is-active' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label={`Choose a date, currently ${shortDate(selectedDate)}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className="date-label-full">{shortDate(selectedDate)}</span>
        <span className="date-label-compact">
          <span className={selectedDate.year !== today.year ? 'archive-weekday' : undefined}>
            {WEEKDAYS[weekdayMon0(selectedDate)].slice(0, 3)}{' '}
          </span>
          {shortDayMonth(selectedDate, today)}
        </span>
      </button>
      {open && (
        <div id={dialogId} className="date-menu" role="dialog" aria-label="Choose a date">
          <div className="date-menu-head">
            <button
              type="button"
              className="text-btn date-menu-arrow"
              aria-label="Previous month"
              onClick={() => setCursor((current) => shiftMonth(current, -1))}
            >
              ←
            </button>
            <span className="date-menu-title">
              {MONTHS[cursor.month]} {cursor.year}
            </span>
            <button
              type="button"
              className="text-btn date-menu-arrow"
              aria-label="Next month"
              disabled={!canAdvanceMonth}
              onClick={() => setCursor((current) => throughToday(shiftMonth(current, 1)))}
            >
              →
            </button>
          </div>
          <div
            className="date-grid"
            role="grid"
            aria-label={`${MONTHS[cursor.month]} ${cursor.year}`}
          >
            <div className="date-weekdays" role="row">
              {WEEKDAYS.map((name) => (
                <span key={name} role="columnheader" className="date-weekday">
                  {name.slice(0, 2)}
                </span>
              ))}
            </div>
            {weeks.map((week) => (
              <div key={formatIsoDate(week[0])} className="date-week" role="row">
                {week.map((day) => {
                  const selected = sameDay(day, selectedDate);
                  const focused = sameDay(day, cursor);
                  const isToday = sameDay(day, today);
                  const outside = day.month !== cursor.month;
                  const future = diffDays(day, today) > 0;
                  const film = !future && (hasMatch?.(day) ?? false);
                  return (
                    <button
                      key={formatIsoDate(day)}
                      type="button"
                      role="gridcell"
                      data-iso={formatIsoDate(day)}
                      disabled={future}
                      tabIndex={focused ? 0 : -1}
                      aria-selected={selected}
                      aria-label={`${WEEKDAYS[weekdayMon0(day)]} ${fmtDmy(day.day, day.month, day.year)}${isToday ? ', today' : ''}${film ? ', has a film' : ''}`}
                      className={`date-day ${outside ? 'is-outside' : ''} ${isToday ? 'is-today' : ''} ${selected ? 'is-selected' : ''}`}
                      onClick={() => choose(day)}
                    >
                      <span className="date-day-num">{day.day}</span>
                      <span className={`date-dot ${film ? 'is-on' : ''}`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="date-menu-foot">
            <button type="button" className="text-btn" onClick={() => choose(today)}>
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
