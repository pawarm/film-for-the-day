import React from 'react';
import { ExternalLink, X, Calendar } from 'lucide-react';
import { fmtDmy, parseMmdd, typeLabel } from '../engine/pick';
import { localTitle, type HomeRegion } from '../engine/region';
import type { TitleRecord } from '../engine/types';

interface FilmDetailModalProps {
  film: TitleRecord | null;
  homeRegion: HomeRegion;
  onClose: () => void;
  onJumpToMmdd: (mmdd: string) => void;
}

export const FilmDetailModal: React.FC<FilmDetailModalProps> = ({
  film,
  homeRegion,
  onClose,
  onJumpToMmdd,
}) => {
  if (!film) return null;
  const localized = localTitle(film.title, film.title_pl, homeRegion);

  const sortedDates = [...(film.dates || [])].sort((a, b) =>
    (a.date || '99-99').localeCompare(b.date || '99-99')
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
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
          All Stored Date Connections ({sortedDates.length})
        </h3>

        {sortedDates.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No dates recorded for this title.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {sortedDates.map((d, idx) => {
              const [m, day] = parseMmdd(d.date);
              const labelDate = m && day ? fmtDmy(day, m, d.year) : d.holiday_name || 'Movable';
              return (
                <div
                  key={`${d.date}-${d.kind}-${d.person}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    fontSize: '0.86rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span className={`kind-pill kind-${d.kind}`}>{d.kind}</span>
                    <div>
                      <div>{d.description || labelDate}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {labelDate}
                        {d.role ? ` • role: ${d.role}` : ''}
                        {d.source ? ` • source: ${d.source}` : ''}
                      </div>
                    </div>
                  </div>
                  {d.date && (
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        onJumpToMmdd(d.date!);
                        onClose();
                      }}
                      title={`Jump to ${d.date} in Daily Pick`}
                    >
                      <Calendar size={13} />
                      {d.date}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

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
