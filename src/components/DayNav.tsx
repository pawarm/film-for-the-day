import React from 'react';

interface DayNavProps {
  canGoBack: boolean;
  canGoForward: boolean;
  /** Null when the day has no film, so there are no details to hide. */
  showExtras: boolean | null;
  onToggleExtras: () => void;
  onShiftDay: (delta: number) => void;
}

/** The bottom bar: hide or show details, and move between days. */
export const DayNav: React.FC<DayNavProps> = ({
  canGoBack,
  canGoForward,
  showExtras,
  onToggleExtras,
  onShiftDay,
}) => (
  <nav className="day-nav" aria-label="Day">
    <button
      type="button"
      className="day-arrow day-arrow-prev"
      onClick={() => onShiftDay(-1)}
      disabled={!canGoBack}
      aria-label="Previous day"
    >
      ←
    </button>
    <div className="day-nav-mid">
      {showExtras !== null && (
        <button
          type="button"
          className="text-btn day-nav-toggle"
          onClick={onToggleExtras}
          aria-label={showExtras ? 'Hide details' : 'Show details'}
          aria-pressed={showExtras}
        >
          <span className="day-nav-toggle-label" aria-hidden="true">
            Details
          </span>
          <span aria-hidden="true" className="details-indicator" />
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
