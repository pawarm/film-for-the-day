import React from 'react';
import type { OtherFilm } from '../useFilmOrder';
import { filmTransitionName } from '../viewTransition';

interface DayNavProps {
  canGoForward: boolean;
  /** Null when the day has no film, so there are no details to hide. */
  showExtras: boolean | null;
  onToggleExtras: () => void;
  onShiftDay: (delta: number) => void;
  /** The day's other films, best first. None hides the button. */
  others: OtherFilm[];
  /** Bring the next of those films forward. */
  onAnother: () => void;
}

function DetailsIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg className="day-nav-toggle-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      {expanded ? (
        <>
          <path d="M3 5.5h10M3 8h10M3 10.5h6" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M3 4.5h10M3 8h10M3 11.5h10" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/** The bottom bar: another film, hide or show details, and the day arrows. */
export const DayNav: React.FC<DayNavProps> = ({
  canGoForward,
  showExtras,
  onToggleExtras,
  onShiftDay,
  others,
  onAnother,
}) => (
  <nav className="day-nav" aria-label="Day">
    <button
      type="button"
      className="day-arrow day-arrow-prev"
      onClick={() => onShiftDay(-1)}
      aria-label="Previous day"
    >
      ←
    </button>
    <div className="day-nav-mid">
      {others.length > 0 && (
        <button type="button" className="text-btn day-nav-another" onClick={onAnother}>
          <span className="day-nav-another-label">Also, </span>
          <span
            className="day-nav-another-title"
            style={{ '--vt-name': filmTransitionName(others[0].id) } as React.CSSProperties}
          >
            {others[0].title}
          </span>
        </button>
      )}
      {showExtras !== null && (
        <button
          type="button"
          className="text-btn day-nav-toggle"
          onClick={onToggleExtras}
          aria-label={showExtras ? 'Hide details' : 'Show details'}
          aria-pressed={showExtras}
        >
          <span className="day-nav-toggle-label" aria-hidden="true">
            {showExtras ? 'Hide details' : 'Show details'}
          </span>
          <DetailsIcon expanded={showExtras} />
        </button>
      )}
    </div>
    <button
      type="button"
      className="day-arrow day-arrow-next"
      disabled={!canGoForward}
      onClick={() => onShiftDay(1)}
      aria-label="Next day"
    >
      →
    </button>
  </nav>
);
