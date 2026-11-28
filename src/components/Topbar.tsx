import React from 'react';
import {
  type CalDate,
  MONTHS,
  parseIsoDateString,
  weekdayMon0,
  WEEKDAYS,
} from '../engine/calendar';
import type { HomeRegion } from '../engine/region';
import { HomeSwitch } from './HomeSwitch';
import { ThemeSwitch } from './ThemeSwitch';

function shortDate(d: CalDate): string {
  const weekday = WEEKDAYS[weekdayMon0(d)].slice(0, 3);
  return `${weekday} ${d.day} ${MONTHS[d.month].slice(0, 3)} ${d.year}`;
}

/** How far the day on screen is from today, e.g. "in 8 days". */
function relativeDay(daysFromToday: number): string {
  if (daysFromToday === 1) return 'tomorrow';
  if (daysFromToday === -1) return 'yesterday';
  return daysFromToday > 0 ? `in ${daysFromToday} days` : `${-daysFromToday} days ago`;
}

interface TopbarProps {
  view: 'card' | 'list';
  selectedDate: CalDate;
  iso: string;
  daysFromToday: number;
  /** The list's name for the right-hand button; empty while lists load. */
  listLabel: string;
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
  onPickDate: (date: CalDate) => void;
  onToggleView: () => void;
  onShowCard: () => void;
}

/** The day on the left (a date picker on the card), the list, home country and appearance on the right. */
export const Topbar: React.FC<TopbarProps> = ({
  view,
  selectedDate,
  iso,
  daysFromToday,
  listLabel,
  homeRegion,
  onHomeRegionChange,
  onPickDate,
  onToggleView,
  onShowCard,
}) => {
  const applyPickedDate = (value: string) => {
    try {
      onPickDate(parseIsoDateString(value));
    } catch {
      // ignore a cleared or partial date
    }
  };

  return (
    <header className="topbar">
      {view === 'card' ? (
        <div className="topbar-date">
          <label className="date-picker-hit">
            <span className="text-btn is-strong" aria-hidden="true">
              {shortDate(selectedDate)}
            </span>
            <input
              className="date-input"
              type="date"
              value={iso}
              aria-label={`Choose a date, currently ${shortDate(selectedDate)}`}
              onInput={(e) => applyPickedDate(e.currentTarget.value)}
              onChange={(e) => {
                applyPickedDate(e.currentTarget.value);
                e.currentTarget.blur();
              }}
            />
          </label>
          {daysFromToday !== 0 && <span className="date-relative">{relativeDay(daysFromToday)}</span>}
        </div>
      ) : (
        <button className="text-btn is-strong" onClick={onShowCard}>
          ← {shortDate(selectedDate)}
        </button>
      )}
      <div className="topbar-side">
        <button
          className={`text-btn ${view === 'list' ? 'is-active' : ''}`}
          onClick={onToggleView}
          title="Films, your list and settings"
        >
          {listLabel}
        </button>
        <HomeSwitch homeRegion={homeRegion} onChange={onHomeRegionChange} />
        <ThemeSwitch />
      </div>
    </header>
  );
};
