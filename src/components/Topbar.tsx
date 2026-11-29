import React from 'react';
import { type CalDate, MONTHS, weekdayMon0, WEEKDAYS } from '../engine/calendar';
import type { HomeRegion } from '../engine/region';
import { DateSwitch } from './DateSwitch';
import { HomeSwitch } from './HomeSwitch';
import { ThemeSwitch } from './ThemeSwitch';

function shortDate(d: CalDate): string {
  const weekday = WEEKDAYS[weekdayMon0(d)].slice(0, 3);
  return `${weekday} ${d.day} ${MONTHS[d.month].slice(0, 3)} ${d.year}`;
}

function ListIcon() {
  return (
    <svg className="topbar-list-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <rect
        x="2.4"
        y="2.8"
        width="4.4"
        height="10.4"
        rx="0.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        d="M8.8 5h4.8M8.8 8h4.8M8.8 11h3.2"
      />
    </svg>
  );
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
  daysFromToday: number;
  /** The list's name for the right-hand button; empty while lists load. */
  listLabel: string;
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
  onPickDate: (date: CalDate) => void;
  /** Days with a film, drawn on the month calendar. */
  hasMatch?: (date: CalDate) => boolean;
  /** Shown beside the date when the day is not today; a click returns to today. */
  onBackToToday: () => void;
  onToggleView: () => void;
  onShowCard: () => void;
}

/** The day on the left (a date picker on the card), the list, home country and appearance on the right. */
export const Topbar: React.FC<TopbarProps> = ({
  view,
  selectedDate,
  daysFromToday,
  listLabel,
  homeRegion,
  onHomeRegionChange,
  onPickDate,
  hasMatch,
  onBackToToday,
  onToggleView,
  onShowCard,
}) => {
  const addYours = ' · add yours';
  const hasHint = listLabel.endsWith(addYours);
  const listName = hasHint ? listLabel.slice(0, -addYours.length) : listLabel;

  return (
    <header className="topbar">
      {view === 'card' ? (
        <div className="topbar-date">
          <DateSwitch selectedDate={selectedDate} onPickDate={onPickDate} hasMatch={hasMatch} />
          {daysFromToday !== 0 && (
            <button type="button" className="date-relative" onClick={onBackToToday}>
              <span className="date-relative-when">{relativeDay(daysFromToday)}</span>
              {' · '}
              <span className="date-relative-back">Back to today</span>
            </button>
          )}
        </div>
      ) : (
        <button className="text-btn is-strong" onClick={onShowCard}>
          ← {shortDate(selectedDate)}
        </button>
      )}
      <div className="topbar-side">
        <button
          className={`text-btn topbar-list ${view === 'list' ? 'is-active' : ''}`}
          onClick={onToggleView}
          aria-label={listLabel || 'Films, your list and settings'}
          title="Films, your list and settings"
        >
          {listName ? (
            <span className="topbar-list-name">{listName}</span>
          ) : (
            <span className="skeleton skeleton-list topbar-list-name" aria-hidden="true" />
          )}
          {hasHint && <span className="topbar-hint">{addYours}</span>}
          <ListIcon />
        </button>
        <HomeSwitch homeRegion={homeRegion} onChange={onHomeRegionChange} />
        <ThemeSwitch />
      </div>
    </header>
  );
};
