import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Download, Sparkles } from 'lucide-react';
import {
  CalDate,
  collectMonthSummaries,
  findRoundAnniversariesInYear,
  formatIsoDate,
  generateIcsCalendar,
  MONTHS,
  WEEKDAYS,
  weekdayMon0,
} from '../engine/pick';
import type { TitleRecord } from '../engine/types';

interface CalendarViewProps {
  titles: TitleRecord[];
  selectedDate: CalDate;
  listName: string;
  onSelectDate: (d: CalDate) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  titles,
  selectedDate,
  listName,
  onSelectDate,
}) => {
  const { year, month } = selectedDate;

  const summaries = useMemo(
    () => collectMonthSummaries(titles, year, month),
    [titles, year, month]
  );

  const roundHighlights = useMemo(
    () => findRoundAnniversariesInYear(titles, year),
    [titles, year]
  );

  const firstWeekday = weekdayMon0({ year, month, day: 1 });
  const leadingBlanks = Array.from({ length: firstWeekday }, (_, i) => i);

  const changeMonth = (delta: number) => {
    let newMonth = month + delta;
    let newYear = year;
    if (newMonth < 1) {
      newMonth = 12;
      newYear--;
    } else if (newMonth > 12) {
      newMonth = 1;
      newYear++;
    }
    onSelectDate({ year: newYear, month: newMonth, day: 1 });
  };

  const handleDownloadIcs = (fullYear: boolean) => {
    const ics = generateIcsCalendar(
      titles,
      year,
      fullYear ? null : month,
      listName
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fullYear
      ? `fftd-${listName}-${year}.ics`
      : `fftd-${listName}-${year}-${String(month).padStart(2, '0')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exactDaysCount = summaries.filter((s) => s.exactCount > 0).length;

  return (
    <div>
      <div className="calendar-header-bar">
        <div>
          <h2
            style={{
              fontFamily: 'var(--font-serif)',
              margin: 0,
              fontSize: '1.45rem',
            }}
          >
            {MONTHS[month]} {year}
          </h2>
          <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            {exactDaysCount} of {summaries.length} days this month have an exact date match on{' '}
            <strong>{listName}</strong>. Click any day to view its full ranking.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
          <button className="btn btn-sm" onClick={() => changeMonth(-1)}>
            <ChevronLeft size={15} /> Prev
          </button>
          <select
            className="input-control"
            value={month}
            onChange={(e) =>
              onSelectDate({ year, month: Number(e.target.value), day: 1 })
            }
          >
            {Object.entries(MONTHS).map(([mNum, mName]) => (
              <option key={mNum} value={mNum}>
                {mName}
              </option>
            ))}
          </select>
          <input
            type="number"
            className="input-control"
            style={{ width: '88px' }}
            value={year}
            onChange={(e) => {
              const y = Number(e.target.value);
              if (y >= 1900 && y <= 2100) {
                onSelectDate({ year: y, month, day: 1 });
              }
            }}
          />
          <button className="btn btn-sm" onClick={() => changeMonth(1)}>
            Next <ChevronRight size={15} />
          </button>
          <button
            className="btn btn-sm"
            onClick={() => handleDownloadIcs(false)}
            title="Export this month's exact matches to Apple / Google Calendar (.ics)"
          >
            <Download size={14} /> Month .ics
          </button>
          <button
            className="btn btn-sm"
            onClick={() => handleDownloadIcs(true)}
            title="Export full year exact matches to Apple / Google Calendar (.ics)"
          >
            <Download size={14} /> {year} .ics
          </button>
        </div>
      </div>

      <div className="calendar-grid">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="calendar-weekday">
            {wd.slice(0, 3)}
          </div>
        ))}
        {leadingBlanks.map((b) => (
          <div key={`blank-${b}`} className="calendar-cell empty" />
        ))}
        {summaries.map((s) => {
          const isSelected = formatIsoDate(selectedDate) === s.iso;
          const top = s.topPick;
          const topReason = top?.reasons[0];
          return (
            <button
              key={s.iso}
              className={`calendar-cell ${s.exactCount > 0 ? 'has-exact' : ''} ${
                isSelected ? 'selected' : ''
              }`}
              onClick={() => onSelectDate(s.date)}
            >
              <div>
                <div className="calendar-cell-top">
                  <span className="calendar-day-num">{s.date.day}</span>
                  <div style={{ display: 'flex', gap: '0.25rem' }}>
                    {s.hasStrongRound && (
                      <span
                        className="badge badge-round"
                        style={{ padding: '0.05rem 0.3rem', fontSize: '0.64rem' }}
                        title="Major round anniversary!"
                      >
                        ★
                      </span>
                    )}
                    {s.exactCount > 0 ? (
                      <span
                        className="badge badge-score"
                        style={{ padding: '0.05rem 0.35rem', fontSize: '0.65rem' }}
                      >
                        {s.exactCount} exact
                      </span>
                    ) : s.nearCount > 0 ? (
                      <span
                        className="badge"
                        style={{ padding: '0.05rem 0.35rem', fontSize: '0.65rem' }}
                      >
                        ±2d
                      </span>
                    ) : null}
                  </div>
                </div>
                {top ? (
                  <>
                    <div className="calendar-pick-title">{top.title}</div>
                    {topReason && (
                      <div className="calendar-pick-reason">{topReason.text}</div>
                    )}
                  </>
                ) : (
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-dim)',
                      marginTop: '0.5rem',
                    }}
                  >
                    No match
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Round Anniversaries in Year */}
      <div style={{ marginTop: '2rem' }}>
        <h3
          style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '1.15rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            marginBottom: '0.75rem',
          }}
        >
          <Sparkles size={18} style={{ color: 'var(--accent)' }} />
          Major Round Anniversaries in {year} (5, 10, 25, 50, 75, 100 yrs)
        </h3>
        {roundHighlights.length === 0 ? (
          <div className="empty-state" style={{ padding: '1.25rem' }}>
            No 5/10/25/50/75/100-year anniversaries found in {year} for this list.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: '0.65rem',
            }}
          >
            {roundHighlights.map((h, idx) => (
              <button
                key={`${h.iso}-${h.id}-${h.kind}-${idx}`}
                onClick={() => onSelectDate(h.date)}
                style={{
                  textAlign: 'left',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.75rem 0.9rem',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.3rem',
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.78rem',
                      color: 'var(--accent)',
                    }}
                  >
                    {h.iso}
                  </span>
                  <span className="badge badge-round">{h.age} yrs</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                  {h.title} {h.filmYear ? `(${h.filmYear})` : ''}
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--text-muted)',
                    marginTop: '0.2rem',
                  }}
                >
                  {h.reasonText}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
