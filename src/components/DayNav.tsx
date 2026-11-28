import React from 'react';
import type { OtherFilm } from '../useFilmOrder';

interface DayNavProps {
  /** Null when the day has no film, so there are no details to hide. */
  showExtras: boolean | null;
  onToggleExtras: () => void;
  onShiftDay: (delta: number) => void;
  /** The day's other films, best first. None hides the button. */
  others: OtherFilm[];
  /** Bring the next of those films forward. */
  onAnother: () => void;
}

/** The bottom bar: another film, hide or show details, and the day arrows. */
export const DayNav: React.FC<DayNavProps> = ({
  showExtras,
  onToggleExtras,
  onShiftDay,
  others,
  onAnother,
}) => (
  <nav className="day-nav" aria-label="Day">
    <div className="day-nav-arrows">
      {others.length > 0 && (
        <button
          type="button"
          className="text-btn day-nav-another"
          aria-label={`Another one, ${others[0].title}`}
          onClick={onAnother}
        >
          <span className="day-nav-another-label">Another one</span>
          <span className="day-nav-another-title">{others[0].title}</span>
        </button>
      )}
      {showExtras !== null && (
        <button type="button" className="text-btn day-nav-toggle" onClick={onToggleExtras}>
          {showExtras ? 'Hide details' : 'Show details'}
        </button>
      )}
      <button type="button" className="day-arrow" onClick={() => onShiftDay(-1)} aria-label="Previous day">
        ←
      </button>
      <button type="button" className="day-arrow" onClick={() => onShiftDay(1)} aria-label="Next day">
        →
      </button>
    </div>
  </nav>
);
