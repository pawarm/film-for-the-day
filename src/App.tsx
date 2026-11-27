import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  ExternalLink,
  Film,
  FolderOpen,
  Info,
  Search,
  Sparkles,
} from 'lucide-react';
import { CalendarView } from './components/CalendarView';
import { FilmDetailModal } from './components/FilmDetailModal';
import { ImportBuildPanel } from './components/ImportBuildPanel';
import {
  addDays,
  CalDate,
  collect,
  fmtDmy,
  formatIsoDate,
  parseIsoDateString,
  parseMmdd,
  todayCalDate,
  typeLabel,
  WEEKDAYS,
  weekdayMon0,
} from './engine/pick';
import {
  getBuiltinSampleList,
  loadAllLists,
  StoredList,
} from './engine/storage';
import type { PickResult, TitleRecord } from './engine/types';

type ActiveTab = 'pick' | 'calendar' | 'lists' | 'catalogue';
type ReasonCategory = 'all' | 'release' | 'people' | 'story_holiday';

export const App: React.FC = () => {
  const [lists, setLists] = useState<StoredList[]>(() => [getBuiltinSampleList()]);
  const [activeListName, setActiveListName] = useState<string>('sample');
  const [activeTab, setActiveTab] = useState<ActiveTab>('pick');
  const [selectedDate, setSelectedDate] = useState<CalDate>(() => {
    const params = new URLSearchParams(window.location.search);
    const dParam = params.get('date');
    if (dParam) {
      try {
        return parseIsoDateString(dParam);
      } catch {
        // ignore invalid query param
      }
    }
    return todayCalDate();
  });

  // Filters for Daily Pick
  const [searchQuery, setSearchQuery] = useState('');
  const [exactOnly, setExactOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [reasonCategory, setReasonCategory] = useState<ReasonCategory>('all');
  const [catalogueQuery, setCatalogueQuery] = useState('');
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

  const titles = useMemo(
    () => activeList?.dataset?.titles || [],
    [activeList]
  );

  const titleById = useMemo(() => {
    const map = new Map<string, TitleRecord>();
    for (const t of titles) {
      map.set(t.id, t);
    }
    return map;
  }, [titles]);

  const allPicksForDate = useMemo(
    () => collect(titles, selectedDate, 2),
    [titles, selectedDate]
  );

  const filteredPicks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPicksForDate.filter((p) => {
      if (exactOnly && !p.has_exact) return false;
      if (typeFilter === 'movie' && p.type && p.type !== 'movie') return false;
      if (typeFilter === 'series' && (!p.type || p.type === 'movie')) return false;
      if (reasonCategory !== 'all') {
        const matchesCat = p.reasons.some((r) => {
          if (reasonCategory === 'release') {
            return ['premiere', 'release_pl', 'release_us', 'release_imdb'].includes(r.kind);
          }
          if (reasonCategory === 'people') {
            return r.kind === 'birth' || r.kind === 'death';
          }
          return ['story', 'event', 'holiday', 'thematic'].includes(r.kind);
        });
        if (!matchesCat) return false;
      }
      if (q) {
        const hay = [
          p.title,
          p.title_pl,
          ...(p.directors || []),
          ...(p.cast || []),
          ...p.reasons.map((r) => r.text),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPicksForDate, exactOnly, typeFilter, reasonCategory, searchQuery]);

  const exactPicks = useMemo(
    () => filteredPicks.filter((p) => p.has_exact),
    [filteredPicks]
  );
  const nearPicks = useMemo(
    () => filteredPicks.filter((p) => !p.has_exact),
    [filteredPicks]
  );

  // Sample/featured dates that have exact matches on the active list (for quick jumping)
  const sampleExactDates = useMemo(() => {
    const counts = new Map<string, { mmdd: string; count: number; label: string }>();
    for (const t of titles) {
      for (const d of t.dates || []) {
        if (!d.date) continue;
        const prev = counts.get(d.date);
        if (!prev) {
          counts.set(d.date, {
            mmdd: d.date,
            count: 1,
            label: t.title,
          });
        } else {
          prev.count++;
        }
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.mmdd.localeCompare(b.mmdd))
      .slice(0, 10);
  }, [titles]);

  const handleJumpToMmdd = (mmdd: string) => {
    const [m, d] = parseMmdd(mmdd);
    if (!m || !d) return;
    setSelectedDate({ year: selectedDate.year, month: m, day: d });
    setActiveTab('pick');
  };

  const weekdayName = WEEKDAYS[weekdayMon0(selectedDate)];
  const currentMmdd = `${String(selectedDate.month).padStart(2, '0')}-${String(
    selectedDate.day
  ).padStart(2, '0')}`;
  const cov = activeList?.dataset?.meta?.coverage;

  const renderFilmCard = (r: PickResult, index: number, isExactSection: boolean) => {
    const exactRs = r.reasons.filter((x) => x.delta === 0);
    const nearRs = r.reasons.filter((x) => x.delta !== 0);
    const shownRs = [...exactRs, ...nearRs].slice(0, 4);
    const fullRecord = titleById.get(r.id) || null;
    const roundReason = r.reasons.find((x) => x.isStrongRound);

    return (
      <div
        key={r.id}
        className={`film-card ${isExactSection ? 'exact-card' : 'near-card'}`}
      >
        <div className="film-card-header">
          <div className="film-title-row">
            <span className="rank-number">#{index + 1}</span>
            <h3 className="film-title">{r.title}</h3>
            {r.year && <span className="film-year">({r.year})</span>}
            {r.title_pl && r.title_pl !== r.title && (
              <span className="film-subtitle-pl">• {r.title_pl}</span>
            )}
          </div>

          <div className="film-badges">
            {roundReason && roundReason.age && (
              <span className="badge badge-round">
                ★ {roundReason.age}th Anniversary
              </span>
            )}
            <span className="badge">{typeLabel(r.type)}</span>
            {r.imdb_rating !== null && r.imdb_rating !== undefined && (
              <span className="badge badge-rating">IMDb {r.imdb_rating}</span>
            )}
            <span className="badge badge-score" title="Date connection score">
              {r.score.toFixed(1)} pts
            </span>
          </div>
        </div>

        <ul className="reasons-list">
          {shownRs.map((rs, idx) => (
            <li key={`${rs.kind}-${rs.date}-${idx}`} className="reason-item">
              <span className={`reason-dot ${rs.delta === 0 ? '' : 'near'}`}>
                {rs.delta === 0 ? '•' : '◦'}
              </span>
              <span className={`kind-pill kind-${rs.kind}`}>
                {rs.kind.replace('release_', 'rel ')}
              </span>
              <span>{rs.text}</span>
            </li>
          ))}
        </ul>

        <div className="film-card-footer">
          <div>
            {r.directors.length > 0 && (
              <span>
                <strong>Dir:</strong> {r.directors.join(', ')}
              </span>
            )}
            {r.cast.length > 0 && (
              <span style={{ marginLeft: r.directors.length > 0 ? '0.85rem' : 0 }}>
                <strong>Cast:</strong> {r.cast.slice(0, 4).join(', ')}
              </span>
            )}
          </div>

          <div className="film-actions">
            {fullRecord && (
              <button
                className="btn btn-sm"
                onClick={() => setInspectedFilm(fullRecord)}
              >
                <Info size={13} /> All Dates ({fullRecord.dates.length})
              </button>
            )}
            <a
              href={`https://www.imdb.com/title/${r.id}/`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              IMDb <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="top-header">
        <div className="brand-group">
          <div className="brand-icon">
            <Clapperboard size={22} />
          </div>
          <div>
            <h1 className="brand-title">Film for the Day</h1>
            <p className="brand-subtitle">
              Date-driven watchlist recommendations • Premieres, Birthdays, History &amp;
              Holidays
            </p>
          </div>
        </div>

        <div className="header-controls">
          <div className="list-selector-pill">
            <label htmlFor="active-list-select">List:</label>
            <select
              id="active-list-select"
              value={activeList?.name || 'sample'}
              onChange={(e) => setActiveListName(e.target.value)}
            >
              {lists.map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name} ({l.dataset?.titles.length || l.titles.length})
                </option>
              ))}
            </select>
          </div>

          <button
            className="btn btn-sm btn-primary"
            onClick={() => setActiveTab('lists')}
          >
            <FolderOpen size={14} /> Import / Build List
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="nav-tabs" aria-label="Main navigation">
        <button
          className={`nav-tab ${activeTab === 'pick' ? 'active' : ''}`}
          onClick={() => setActiveTab('pick')}
        >
          <Sparkles size={15} />
          Daily Pick
          <span className="tab-badge">{exactPicks.length} exact</span>
        </button>

        <button
          className={`nav-tab ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveTab('calendar')}
        >
          <CalendarIcon size={15} />
          Calendar &amp; Anniversaries
        </button>

        <button
          className={`nav-tab ${activeTab === 'catalogue' ? 'active' : ''}`}
          onClick={() => setActiveTab('catalogue')}
        >
          <Film size={15} />
          All Titles
          <span className="tab-badge">{titles.length}</span>
        </button>

        <button
          className={`nav-tab ${activeTab === 'lists' ? 'active' : ''}`}
          onClick={() => setActiveTab('lists')}
        >
          <FolderOpen size={15} />
          Lists &amp; Builder
          <span className="tab-badge">{lists.length}</span>
        </button>
      </nav>

      {/* TAB 1: DAILY PICK */}
      {activeTab === 'pick' && (
        <div>
          <div className="date-hero">
            <div className="date-hero-top">
              <div>
                <h2 className="date-headline">
                  {weekdayName},{' '}
                  {fmtDmy(selectedDate.day, selectedDate.month, selectedDate.year)}
                </h2>
                <p className="date-subline">
                  Showing ranked connections from list{' '}
                  <strong>{activeList?.name}</strong> ({titles.length} titles)
                </p>
              </div>

              <div className="date-nav-controls">
                <button
                  className="btn btn-sm"
                  onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                  title="Previous day"
                >
                  <ChevronLeft size={15} /> Yesterday
                </button>
                <input
                  type="date"
                  className="input-control"
                  value={formatIsoDate(selectedDate)}
                  onChange={(e) => {
                    if (e.target.value) {
                      try {
                        setSelectedDate(parseIsoDateString(e.target.value));
                      } catch {
                        // ignore invalid date
                      }
                    }
                  }}
                />
                <button
                  className="btn btn-sm"
                  onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                  title="Next day"
                >
                  Tomorrow <ChevronRight size={15} />
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setSelectedDate(todayCalDate())}
                >
                  Today
                </button>
              </div>
            </div>

            {sampleExactDates.length > 0 && (
              <div className="quick-dates-strip">
                <span className="quick-dates-label">Hot dates on this list:</span>
                {sampleExactDates.map((d) => (
                  <button
                    key={d.mmdd}
                    className={`quick-date-chip ${
                      currentMmdd === d.mmdd ? 'active' : ''
                    }`}
                    onClick={() => handleJumpToMmdd(d.mmdd)}
                    title={`${d.count} exact matches (e.g. ${d.label})`}
                  >
                    {d.mmdd} ({d.count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Filter Bar */}
          <div className="filter-bar">
            <div className="filter-search">
              <Search size={15} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Filter by title, director, actor, or reason…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select
              className="input-control"
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value as ReasonCategory)}
            >
              <option value="all">All date reasons</option>
              <option value="release">Premieres only</option>
              <option value="people">Birthdays &amp; deaths</option>
              <option value="story_holiday">Story, history &amp; holidays</option>
            </select>

            <select
              className="input-control"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'all' | 'movie' | 'series')
              }
            >
              <option value="all">All types</option>
              <option value="movie">Movies only</option>
              <option value="series">Series / Mini only</option>
            </select>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={exactOnly}
                onChange={(e) => setExactOnly(e.target.checked)}
              />
              Exact day only
            </label>
          </div>

          {/* Exact Matches */}
          <div className="section-header">
            <h2 className="section-title">
              Exact matches for this day ({exactPicks.length})
            </h2>
          </div>

          {exactPicks.length === 0 ? (
            <div className="empty-state">
              No exact matches on{' '}
              {fmtDmy(selectedDate.day, selectedDate.month, selectedDate.year)} for list{' '}
              <strong>{activeList?.name}</strong>.
              {sampleExactDates.length > 0 && (
                <div style={{ marginTop: '0.6rem', fontSize: '0.84rem' }}>
                  Tip: Click one of the <strong>Hot dates on this list</strong> chips
                  above or switch to the <strong>Calendar</strong> tab to explore all
                  dates!
                </div>
              )}
            </div>
          ) : (
            <div className="film-grid">
              {exactPicks.map((r, i) => renderFilmCard(r, i, true))}
            </div>
          )}

          {/* Nearby Matches */}
          {!exactOnly && (
            <>
              <div className="section-header" style={{ marginTop: '2.25rem' }}>
                <h2 className="section-title">
                  Nearby dates (±2 days) ({nearPicks.length})
                </h2>
              </div>

              {nearPicks.length === 0 ? (
                <div className="empty-state" style={{ padding: '1.5rem' }}>
                  No nearby matches within ±2 days.
                </div>
              ) : (
                <div className="film-grid">
                  {nearPicks.map((r, i) => renderFilmCard(r, i, false))}
                </div>
              )}
            </>
          )}

          {/* Coverage Footer */}
          {cov && (
            <div
              style={{
                marginTop: '2.5rem',
                padding: '1rem 1.25rem',
                borderRadius: '10px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
              }}
            >
              <strong>Data coverage ({activeList?.name}):</strong> {cov.titles} titles on
              the list • {cov.with_any_date} with at least one date •{' '}
              {cov.with_release_day} with a month-and-day premiere •{' '}
              {cov.with_person_day} with a director/crew/cast birth or death date •{' '}
              {cov.with_story_or_event} with a story, historical, or themed date •{' '}
              {cov.with_polish_premiere} with a Polish premiere in Wikidata.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CALENDAR */}
      {activeTab === 'calendar' && (
        <CalendarView
          titles={titles}
          selectedDate={selectedDate}
          listName={activeList?.name || 'sample'}
          onSelectDate={(d) => {
            setSelectedDate(d);
            setActiveTab('pick');
          }}
        />
      )}

      {/* TAB 3: CATALOGUE / ALL TITLES */}
      {activeTab === 'catalogue' && (
        <div>
          <div className="filter-bar">
            <div className="filter-search">
              <Search size={15} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search titles, directors, cast, or Polish title…"
                value={catalogueQuery}
                onChange={(e) => setCatalogueQuery(e.target.value)}
              />
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: '0.85rem',
            }}
          >
            {titles
              .filter((t) => {
                const q = catalogueQuery.trim().toLowerCase();
                if (!q) return true;
                const hay = [
                  t.title,
                  t.title_pl,
                  t.id,
                  ...(t.directors || []),
                  ...(t.cast || []),
                ]
                  .join(' ')
                  .toLowerCase();
                return hay.includes(q);
              })
              .map((t) => (
                <div
                  key={t.id}
                  className="film-card"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setInspectedFilm(t)}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.5rem',
                    }}
                  >
                    <div>
                      <h3 className="film-title" style={{ fontSize: '1.08rem' }}>
                        {t.title}{' '}
                        {t.year && <span className="film-year">({t.year})</span>}
                      </h3>
                      {t.title_pl && t.title_pl !== t.title && (
                        <div className="film-subtitle-pl">{t.title_pl}</div>
                      )}
                    </div>
                    <span className="badge badge-score">
                      {(t.dates || []).length} dates
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      marginTop: '0.65rem',
                    }}
                  >
                    {(t.directors || []).length > 0 && (
                      <div>Dir: {(t.directors || []).join(', ')}</div>
                    )}
                    {(t.cast || []).length > 0 && (
                      <div style={{ marginTop: '0.2rem' }}>
                        Cast: {(t.cast || []).slice(0, 3).join(', ')}
                      </div>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TAB 4: LISTS & BUILDER */}
      {activeTab === 'lists' && (
        <ImportBuildPanel
          lists={lists}
          activeListName={activeList?.name || 'sample'}
          onSelectList={(name) => {
            setActiveListName(name);
            setActiveTab('pick');
          }}
          onListsChanged={refreshLists}
        />
      )}

      {/* Film Detail Modal */}
      <FilmDetailModal
        film={inspectedFilm}
        onClose={() => setInspectedFilm(null)}
        onJumpToMmdd={handleJumpToMmdd}
      />
    </div>
  );
};
