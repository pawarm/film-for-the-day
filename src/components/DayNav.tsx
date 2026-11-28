import React from 'react';

interface DayNavProps {
  /** Null when the day has nothing extra to hide or show. */
  showExtras: boolean | null;
  onToggleExtras: () => void;
  onShiftDay: (delta: number) => void;
}

/** The bottom bar: hide or show extras, and the day arrows. */
export const DayNav: React.FC<DayNavProps> = ({ showExtras, onToggleExtras, onShiftDay }) => (
  <nav className="day-nav" aria-label="Change day">
    <div className="day-nav-arrows">
      {showExtras !== null && (
        <button className="text-btn day-nav-toggle" onClick={onToggleExtras}>
          {showExtras ? 'Hide extras' : 'Show extras'}
        </button>
      )}
      <button className="day-arrow" onClick={() => onShiftDay(-1)} aria-label="Previous day">
        ←
      </button>
      <button className="day-arrow" onClick={() => onShiftDay(1)} aria-label="Next day">
        →
      </button>
    </div>
  </nav>
);
