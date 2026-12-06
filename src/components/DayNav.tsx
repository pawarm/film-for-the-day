import React from 'react';

interface DayNavProps {
  canGoForward: boolean;
  /** Null when the day has no film, so there are no details to hide. */
  showExtras: boolean | null;
  onToggleExtras: () => void;
  onShiftDay: (delta: number) => void;
}

function DetailsIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg
      className="day-nav-toggle-icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
    >
      {expanded ? (
        <>
          <path
            d="M3 5.5h10M3 8h10M3 10.5h6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path
            d="M3 4.5h10M3 8h10M3 11.5h10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}

/** The bottom bar: hide or show details, and move between days. */
export const DayNav: React.FC<DayNavProps> = ({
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
