import React from 'react';

interface DayNavProps {
  canGoBack: boolean;
  canGoForward: boolean;
  countdown?: React.ReactNode;
  onShiftDay: (delta: number) => void;
}

/** The bottom bar: move between days. */
export const DayNav: React.FC<DayNavProps> = ({
  canGoBack,
  canGoForward,
  countdown,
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
      <span aria-hidden="true">←</span>
      <span className="day-arrow-label" aria-hidden="true">
        Previous
      </span>
    </button>
    {countdown}
    <button
      type="button"
      className="day-arrow day-arrow-next"
      disabled={!canGoForward}
      onClick={() => onShiftDay(1)}
      aria-label="Next day"
    >
      <span aria-hidden="true">→</span>
      <span className="day-arrow-label" aria-hidden="true">
        Next
      </span>
    </button>
  </nav>
);
