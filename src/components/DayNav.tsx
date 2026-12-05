import React from 'react';

interface DayNavProps {
  canGoForward: boolean;
  /** Null when the day has no film, so there are no details to hide. */
  showExtras: boolean | null;
  onToggleExtras: () => void;
  onShiftDay: (delta: number) => void;
  onSeen: (() => void) | null;
  seenNotice: string | null;
  onUndo: () => void;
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

/** The bottom bar: seen status, hide or show details, and the day arrows. */
export const DayNav: React.FC<DayNavProps> = ({
  canGoForward,
  showExtras,
  onToggleExtras,
  onShiftDay,
  onSeen,
  seenNotice,
  onUndo,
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
      <div className="day-nav-seen">
        {onSeen && (
          <button type="button" className="text-btn day-nav-seen-button" onClick={onSeen}>
            Already seen it
          </button>
        )}
        <div className="seen-notice" role="status" aria-atomic="true">
          {seenNotice && (
            <>
              <span><span className="sr-only">{seenNotice}. </span>Marked as seen</span>
              <button type="button" className="text-btn" onClick={onUndo} aria-label={`Undo marking ${seenNotice} as seen`}>
                Undo
              </button>
            </>
          )}
        </div>
      </div>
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
