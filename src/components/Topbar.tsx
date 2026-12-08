import React from 'react';
import { type CalDate, MONTHS, weekdayMon0, WEEKDAYS } from '../engine/calendar';
import { DateSwitch } from './DateSwitch';

function shortDate(d: CalDate, withYear = true): string {
  const weekday = WEEKDAYS[weekdayMon0(d)].slice(0, 3);
  const date = `${weekday} ${d.day} ${MONTHS[d.month].slice(0, 3)}`;
  return withYear ? `${date} ${d.year}` : date;
}

/** How far back the selected day is. */
function relativeDay(daysFromToday: number): string {
  if (daysFromToday === -1) return 'yesterday';
  return `${-daysFromToday} days ago`;
}

interface TopbarProps {
  view: 'card' | 'list' | 'settings';
  selectedDate: CalDate;
  today: CalDate;
  daysFromToday: number;
  onPickDate: (date: CalDate) => void;
  /** Days with a film, drawn on the month calendar. */
  hasMatch?: (date: CalDate) => boolean;
  /** Shown beside the date when the day is not today; a click returns to today. */
  onBackToToday: () => void;
  onToggleView: () => void;
  onShowCard: () => void;
  onToggleSettings: () => void;
}

/** The day on the left (a date picker on the card), Library and Settings on the right. */
export const Topbar: React.FC<TopbarProps> = ({
  view,
  selectedDate,
  today,
  daysFromToday,
  onPickDate,
  hasMatch,
  onBackToToday,
  onToggleView,
  onShowCard,
  onToggleSettings,
}) => {
  return (
    <header className="topbar">
      {view === 'card' ? (
        <div className="topbar-date">
          <DateSwitch
            selectedDate={selectedDate}
            today={today}
            onPickDate={onPickDate}
            hasMatch={hasMatch}
          />
          {daysFromToday !== 0 && (
            <button
              type="button"
              className="date-relative"
              aria-label={`${relativeDay(daysFromToday)} · Back to today`}
              onClick={onBackToToday}
            >
              <span className="date-relative-when">{relativeDay(daysFromToday)}</span>
              <span className="date-relative-separator"> · </span>
              <span className="date-relative-back">
                <span className="back-to-prefix">Back to </span>today
              </span>
            </button>
          )}
        </div>
      ) : (
        <button className="text-btn is-strong" onClick={onShowCard}>
          <span className="date-label-full">← {shortDate(selectedDate)}</span>
          <span className="date-label-compact">← {shortDate(selectedDate, false)}</span>
        </button>
      )}
      <div className="topbar-side">
        <button
          className={`text-btn topbar-list ${view === 'list' ? 'is-active' : ''}`}
          aria-pressed={view === 'list'}
          onClick={onToggleView}
          title="Films, your list and settings"
        >
          Library
        </button>
        <button
          type="button"
          className={`text-btn topbar-settings ${view === 'settings' ? 'is-active' : ''}`}
          id="settings-toggle"
          aria-label="Settings"
          title="Settings"
          aria-pressed={view === 'settings'}
          onClick={onToggleSettings}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
            <path d="M9.8 3h4.4l.5 2.4 1.7 1 2.4-.8 2.2 3.8-1.9 1.6v2l1.9 1.6-2.2 3.8-2.4-.8-1.7 1-.5 2.4H9.8l-.5-2.4-1.7-1-2.4.8L3 14.6 4.9 13v-2L3 9.4l2.2-3.8 2.4.8 1.7-1 .5-2.4Z" />
          </svg>
        </button>
      </div>
    </header>
  );
};
