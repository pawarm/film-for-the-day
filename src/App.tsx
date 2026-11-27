import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DayStrip } from './components/DayStrip';
import { FilmDetailModal } from './components/FilmDetailModal';
import { ListView } from './components/ListView';
import { TitleCard } from './components/TitleCard';
import {
  addDays,
  collect,
  diffDays,
  exactMatchIndex,
  findNextMatch,
  formatIsoDate,
  MONTHS,
  parseIsoDateString,
  parseMmdd,
  todayCalDate,
  WEEKDAYS,
  weekdayMon0,
} from './engine/pick';
import type { CalDate } from './engine/pick';
import { getBuiltinSampleList, loadAllLists } from './engine/storage';
import type { StoredList } from './engine/storage';
import type { TitleRecord } from './engine/types';

type View = 'card' | 'list';

function shortDate(d: CalDate): string {
  const weekday = WEEKDAYS[weekdayMon0(d)].slice(0, 3);
  return `${weekday} ${d.day} ${MONTHS[d.month].slice(0, 3)} ${d.year}`;
}

/** How far the day on screen is from today, e.g. "in 8 days". */
function relativeDay(daysFromToday: number): string {
  if (daysFromToday === 1) return 'tomorrow';
  if (daysFromToday === -1) return 'yesterday';
  return daysFromToday > 0 ? `in ${daysFromToday} days` : `${-daysFromToday} days ago`;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export const App: React.FC = () => {
  const [lists, setLists] = useState<StoredList[]>(() => [getBuiltinSampleList()]);
  const [activeListName, setActiveListName] = useState<string>('sample');
  const [view, setView] = useState<View>('card');
  const [selectedDate, setSelectedDate] = useState<CalDate>(() => {
    const dParam = new URLSearchParams(window.location.search).get('date');
    if (dParam) {
      try {
        return parseIsoDateString(dParam);
      } catch {
        // ignore invalid query param
      }
    }
    return todayCalDate();
  });
  const [inspectedFilm, setInspectedFilm] = useState<TitleRecord | null>(null);

  const refreshLists = useCallback(async () => {
    const loaded = await loadAllLists();
    setLists(loaded);
    if (loaded.length > 1 && activeListName === 'sample') {
      const watch = loaded.find((l) => l.name === 'watchlist');
      if (watch) setActiveListName('watchlist');
    }
  }, [activeListName]);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const activeList = useMemo(
    () => lists.find((l) => l.name === activeListName) || lists[0],
    [lists, activeListName]
  );

  const titles = useMemo(() => activeList?.dataset?.titles || [], [activeList]);

  const titleById = useMemo(() => {
    const map = new Map<string, TitleRecord>();
    for (const t of titles) {
      map.set(t.id, t);
    }
    return map;
  }, [titles]);

  const picks = useMemo(() => collect(titles, selectedDate), [titles, selectedDate]);

  const hasMatch = useMemo(() => exactMatchIndex(titles), [titles]);
  const dateInputRef = useRef<HTMLInputElement>(null);

  const nextMatch = useMemo(
    () => (picks.length === 0 ? findNextMatch(titles, selectedDate) : null),
    [picks, titles, selectedDate]
  );

  const shiftDay = useCallback((delta: number) => {
    setSelectedDate((d) => addDays(d, delta));
  }, []);

  const modalOpen = inspectedFilm !== null;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (view !== 'card') {
        if (e.key === 'Escape') setView('card');
        return;
      }
      if (e.key === 'ArrowLeft') shiftDay(-1);
      if (e.key === 'ArrowRight') shiftDay(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, modalOpen, shiftDay]);

  const handleJumpToMmdd = (mmdd: string) => {
    const [m, d] = parseMmdd(mmdd);
    if (!m || !d) return;
    setSelectedDate({ year: selectedDate.year, month: m, day: d });
    setView('card');
  };

  /** Any date, however far away, through the browser's own date picker. */
  const openDatePicker = () => {
    const input = dateInputRef.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  };

  const iso = formatIsoDate(selectedDate);
  const today = todayCalDate();
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const listLabel = activeList?.isBuiltin
    ? `${activeList.name} list · add yours`
    : activeList?.name;

  return (
    <div className={`app-shell ${view === 'card' ? 'is-card' : ''}`}>
      <header className="topbar">
        {view === 'card' ? (
          <div className="topbar-date">
            <button className="text-btn is-strong" onClick={openDatePicker} title="Choose a date">
              {shortDate(selectedDate)}
            </button>
            <input
              ref={dateInputRef}
              className="date-input"
              type="date"
              value={iso}
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                try {
                  setSelectedDate(parseIsoDateString(e.target.value));
                } catch {
                  // ignore a cleared or partial date
                }
              }}
            />
            {!isToday && <span className="date-relative">{relativeDay(daysFromToday)}</span>}
          </div>
        ) : (
          <button className="text-btn is-strong" onClick={() => setView('card')}>
            ← {shortDate(selectedDate)}
          </button>
        )}
        <button
          className={`text-btn ${view === 'list' ? 'is-active' : ''}`}
          onClick={() => setView(view === 'list' ? 'card' : 'list')}
          title="Titles, lists and import"
        >
          {listLabel}
        </button>
      </header>

      {view === 'card' && (
        <>
          <DayStrip
            selectedDate={selectedDate}
            today={today}
            active={!isToday}
            hasMatch={hasMatch}
            onSelect={setSelectedDate}
          />
          <TitleCard
            key={`${activeList?.name}|${iso}`}
            picks={picks}
            next={nextMatch}
            selectedDate={selectedDate}
            isToday={isToday}
            onShiftDay={shiftDay}
            onJumpTo={setSelectedDate}
            onInspect={(id) => setInspectedFilm(titleById.get(id) || null)}
          />
          <nav className="day-nav" aria-label="Change day">
            {isToday ? (
              <span />
            ) : (
              <button className="text-btn" onClick={() => setSelectedDate(todayCalDate())}>
                Back to today
              </button>
            )}
            <div className="day-nav-arrows">
              <button className="day-arrow" onClick={() => shiftDay(-1)} aria-label="Previous day">
                ←
              </button>
              <button className="day-arrow" onClick={() => shiftDay(1)} aria-label="Next day">
                →
              </button>
            </div>
          </nav>
        </>
      )}

      {view === 'list' && activeList && (
        <ListView
          lists={lists}
          activeList={activeList}
          onSelectList={(name) => {
            setActiveListName(name);
            setView('card');
          }}
          onListsChanged={refreshLists}
          onInspect={setInspectedFilm}
        />
      )}

      <FilmDetailModal
        film={inspectedFilm}
        onClose={() => setInspectedFilm(null)}
        onJumpToMmdd={handleJumpToMmdd}
      />
    </div>
  );
};
