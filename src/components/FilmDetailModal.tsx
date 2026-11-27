import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ExternalLink, Eye, EyeOff, Plus, X } from 'lucide-react';
import {
  buildUserDate,
  dateNeedsPerson,
  defaultIncludeYear,
  USER_DATE_KINDS,
  visibleDates,
} from '../engine/dateEdits';
import {
  holidayLabel,
  kindLabel,
  longDate,
  nextOccurrence,
  shortDayMonth,
} from '../engine/dateLabels';
import { fmtDmy, parseIsoDateString, parseMmdd, typeLabel, type CalDate } from '../engine/pick';
import { localTitle, type HomeRegion } from '../engine/region';
import type { DateEntry, DateKind, PersonRole, TitleRecord } from '../engine/types';

interface FilmDetailModalProps {
  film: TitleRecord | null;
  homeRegion: HomeRegion;
  defaultIso: string;
  onClose: () => void;
  /** Show this day on the card. */
  onJumpTo: (date: CalDate) => void;
  onHideDate: (titleId: string, item: DateEntry) => void;
  onShowDate: (titleId: string, item: DateEntry) => void;
  onAddDate: (titleId: string, item: DateEntry) => void;
}

const ROLES: PersonRole[] = ['director', 'writer', 'composer', 'cast'];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Dialog focus handling: focus moves into the dialog when it opens, Tab stays
 * inside it, Escape closes it, and focus goes back where it was on close.
 */
function useDialogFocus(open: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [open]);

  return dialogRef;
}

export const FilmDetailModal: React.FC<FilmDetailModalProps> = ({
  film,
  homeRegion,
  defaultIso,
  onClose,
  onJumpTo,
  onHideDate,
  onShowDate,
  onAddDate,
}) => {
  const [iso, setIso] = useState(defaultIso);
  const [kind, setKind] = useState<DateKind>('story');
  const [note, setNote] = useState('');
  const [person, setPerson] = useState('');
  const [role, setRole] = useState<PersonRole>('director');
  /** Null until the user ticks or unticks the box; then their choice sticks. */
  const [yearChoice, setYearChoice] = useState<boolean | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const dialogRef = useDialogFocus(film !== null, onClose);

  useEffect(() => {
    setIso(defaultIso);
    setKind('story');
    setNote('');
    setPerson('');
    setRole('director');
    setYearChoice(null);
    setFormError(null);
  }, [film?.id, defaultIso]);

  if (!film) return null;
  const localized = localTitle(film.title, film.title_pl, homeRegion);

  const sortedDates = [...(film.dates || [])].sort((a, b) => {
    if (!!a.hidden !== !!b.hidden) return a.hidden ? 1 : -1;
    return (a.date || '99-99').localeCompare(b.date || '99-99');
  });
  const visibleCount = visibleDates(film.dates).length;
  const needsPerson = dateNeedsPerson(kind);
  const onScreen = parseIsoDateString(defaultIso);
  const includeYear = yearChoice ?? defaultIncludeYear(iso, defaultIso);
  const pickedYear = /^\d{4}/.exec(iso)?.[0];

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const item = buildUserDate({
      iso,
      kind,
      description: note,
      person,
      role: needsPerson ? role : null,
      includeYear,
    });
    if (!item) {
      setFormError(
        needsPerson ? 'Pick a date and name the person.' : 'Pick a valid date.'
      );
      return;
    }
    onAddDate(film.id, item);
    setNote('');
    setPerson('');
    setFormError(null);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="film-detail-title"
        tabIndex={-1}
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem',
            borderBottom: '1px solid var(--border)',
            paddingBottom: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h2
              id="film-detail-title"
              style={{
                fontFamily: 'var(--font-serif)',
                margin: 0,
                fontSize: '1.45rem',
              }}
            >
              {film.title}{' '}
              {film.year ? (
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                  ({film.year})
                </span>
              ) : null}
            </h2>
            {localized && (
              <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Local title: <em>{localized}</em>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.45rem',
                marginTop: '0.55rem',
              }}
            >
              <span className="badge">{typeLabel(film.type)}</span>
              <span className="badge">{film.id}</span>
              {film.imdb_rating && (
                <span className="badge badge-rating">IMDb {film.imdb_rating}</span>
              )}
              {(film.genres || []).map((g) => (
                <span key={g} className="badge">
                  {g}
                </span>
              ))}
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.75rem',
            fontSize: '0.84rem',
            background: 'var(--bg-subtle)',
            padding: '0.85rem',
            borderRadius: '8px',
            marginBottom: '1.25rem',
          }}
        >
          {film.directors && film.directors.length > 0 && (
            <div>
              <strong style={{ color: 'var(--text-muted)' }}>Director:</strong>{' '}
              {film.directors.join(', ')}
            </div>
          )}
          {film.writers && film.writers.length > 0 && (
            <div>
              <strong style={{ color: 'var(--text-muted)' }}>Writer:</strong>{' '}
              {film.writers.join(', ')}
            </div>
          )}
          {film.composers && film.composers.length > 0 && (
            <div>
              <strong style={{ color: 'var(--text-muted)' }}>Composer:</strong>{' '}
              {film.composers.join(', ')}
            </div>
          )}
          {film.cast && film.cast.length > 0 && (
            <div style={{ gridColumn: '1 / -1' }}>
              <strong style={{ color: 'var(--text-muted)' }}>Lead Cast:</strong>{' '}
              {film.cast.join(', ')}
            </div>
          )}
        </div>

        <h3
          style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '1.08rem',
            margin: '0 0 0.75rem',
          }}
        >
          Dates ({visibleCount}
          {sortedDates.length > visibleCount
            ? `, ${sortedDates.length - visibleCount} hidden`
            : ''}
          )
        </h3>

        {sortedDates.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No dates recorded for this title.</p>
        ) : (
          <div className="date-rows">
            {sortedDates.map((d, idx) => {
              const [m, day] = parseMmdd(d.date);
              const labelDate =
                m && day
                  ? fmtDmy(day, m, d.year)
                  : d.holiday_name
                  ? holidayLabel(d.holiday_name)
                  : 'Movable';
              const next = nextOccurrence(d, onScreen);
              return (
                <div
                  key={`${d.id || d.date}-${d.kind}-${d.person}-${idx}`}
                  className={`date-row ${d.hidden ? 'is-hidden' : ''}`}
                >
                  <div className="date-row-main">
                    <span className={`kind-pill kind-${d.kind}`}>{kindLabel(d.kind)}</span>
                    <div>
                      <div>{d.description || labelDate}</div>
                      <div className="date-row-meta">
                        {labelDate}
                        {d.role ? ` • role: ${d.role}` : ''}
                        {d.source ? ` • source: ${d.source}` : ''}
                        {d.hidden ? ' • hidden' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="date-row-actions">
                    {next && (
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          onJumpTo(next);
                          onClose();
                        }}
                        title={`Show ${longDate(next)}`}
                        aria-label={`Show ${longDate(next)}`}
                      >
                        <Calendar size={13} />
                        {shortDayMonth(next, onScreen)}
                      </button>
                    )}
                    {d.hidden ? (
                      <button
                        className="btn btn-sm"
                        onClick={() => onShowDate(film.id, d)}
                        title="Show this date again"
                      >
                        <Eye size={13} />
                        Show
                      </button>
                    ) : (
                      <button
                        className="btn btn-sm"
                        onClick={() => onHideDate(film.id, d)}
                        title="Hide this date from daily picks"
                      >
                        <EyeOff size={13} />
                        Hide
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <form className="date-add" onSubmit={submitAdd}>
          <h3>
            <Plus size={16} />
            Add a date
          </h3>
          <p>
            Stored in this browser with the list. Hidden and added dates survive a rebuild.
          </p>
          <div className="date-add-grid">
            <label>
              Day
              <input
                className="input-control"
                type="date"
                value={iso}
                onChange={(e) => setIso(e.target.value)}
                required
              />
            </label>
            <label>
              Kind
              <select
                className="input-control"
                value={kind}
                onChange={(e) => setKind(e.target.value as DateKind)}
              >
                {USER_DATE_KINDS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="date-add-note">
              Note
              <input
                className="input-control"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What happened, or leave blank"
              />
            </label>
            {needsPerson && (
              <>
                <label>
                  Person
                  <input
                    className="input-control"
                    type="text"
                    value={person}
                    onChange={(e) => setPerson(e.target.value)}
                    placeholder="Name"
                    required
                  />
                </label>
                <label>
                  Role
                  <select
                    className="input-control"
                    value={role || 'cast'}
                    onChange={(e) => setRole(e.target.value as PersonRole)}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r || ''}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </div>
          <label className="date-add-year">
            <input
              type="checkbox"
              checked={includeYear}
              onChange={(e) => setYearChoice(e.target.checked)}
            />
            {pickedYear ? `Count years since ${pickedYear} (anniversaries)` : 'Count the year (anniversaries)'}
          </label>
          {formError && <p className="date-add-error">{formError}</p>}
          <button className="btn btn-sm btn-primary" type="submit">
            Add date
          </button>
        </form>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.6rem',
            marginTop: '1.25rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border)',
          }}
        >
          <a
            href={`https://www.imdb.com/title/${film.id}/`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
          >
            Open on IMDb <ExternalLink size={13} />
          </a>
          <a
            href={`https://letterboxd.com/imdb/${film.id}/`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
          >
            Open on Letterboxd <ExternalLink size={13} />
          </a>
          <button className="btn btn-sm btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
