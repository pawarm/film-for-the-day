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
  backToLibrary?: boolean;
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
  backToLibrary,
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
              <span className="date-relative-back">Back to today</span>
            </button>
          )}
        </div>
      ) : (
        <button className="text-btn is-strong" onClick={onShowCard}>
          {backToLibrary ? (
            '← Library'
          ) : (
            <>
              <span className="date-label-full">← {shortDate(selectedDate)}</span>
              <span className="date-label-compact">← {shortDate(selectedDate, false)}</span>
            </>
          )}
        </button>
      )}
      <div className="topbar-side">
        <button
          className={`text-btn topbar-list ${view === 'list' ? 'is-active' : ''}`}
          aria-pressed={view === 'list'}
          onClick={onToggleView}
          title="Films, your list and viewing history"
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
          Settings
        </button>
      </div>
    </header>
  );
};
