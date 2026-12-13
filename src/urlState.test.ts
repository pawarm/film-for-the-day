import { describe, expect, it, vi } from 'vitest';
import type { CalDate } from './engine/calendar';
import type { PickResult } from './engine/types';
import {
  isHomeScreenApp,
  liveShareSearch,
  parseBootSearch,
  replaceShareSearch,
  ticketSearch,
} from './urlState';

const today = { year: 2026, month: 11, day: 28 };
const date = { year: 2026, month: 11, day: 27 };
const empty = { date: null, home: null, film: null, sealed: false };
const pick: PickResult = {
  film: { id: 'tt0074958', title: 'A Film & a Friend?', year: 1976, dates: [] },
  score: 0,
  reasons: [],
  has_exact: false,
  kind: 'nearby',
};
const boot = (query: string) => parseBootSearch(query, false, today);

describe('share URLs', () => {
  it('writes and reads a sealed ticket with just the date and home', () => {
    const search = ticketSearch(date, 'PL');
    expect(search).toBe('?d=2026-11-27&home=pl');
    expect(boot(search)).toEqual({ date, home: 'PL', film: null, sealed: true });
  });

  it('round-trips an open film with just enough information to display it offline', () => {
    expect(boot(ticketSearch(date, 'WORLD', pick))).toEqual({
      date,
      home: 'WORLD',
      film: pick.film.id,
      title: pick.film.title,
      year: pick.film.year,
      sealed: false,
      fallback: 'nearby',
    });
  });

  it('opens legacy film IDs and ignores list information', () => {
    expect(boot('?date=2026-11-27&v=legacy&list=sample&film=tt0074958')).toEqual({
      date,
      home: null,
      film: 'tt0074958',
      sealed: false,
    });
  });

  it.each([
    '?d=2026-12-01&home=pl',
    '?d=2025-11-28&home=pl',
    '?d=2026-02-29&home=pl',
    '?date=bad&film=tt0074958',
    '?film=tt0074958&title=Network',
  ])('falls back to today for %s', (search) => {
    expect(boot(search)).toEqual(empty);
  });

  it.each(['?d=2026-11-27&home=unknown', '?d=2026-11-27&home=pl&film=bad'])(
    'does not treat %s as a sealed ticket',
    (search) => {
      expect(boot(search).sealed).toBe(false);
    }
  );

  it('opens an installed app on today even when there is a ticket date', () => {
    expect(parseBootSearch(ticketSearch(date, 'US'), true, today)).toEqual(empty);
  });

  it('keeps archive dates but drops the day from the ordinary Today address', () => {
    expect(liveShareSearch(today, today)).toBe('');
    expect(liveShareSearch(date, today)).toBe('?date=2026-11-27');
    expect(liveShareSearch(date, today, 'tt0074958')).toBe('?date=2026-11-27&film=tt0074958');
  });
});

describe('history and installed mode', () => {
  it('preserves the path, hash and existing history state', () => {
    const location = { pathname: '/development/', search: '', hash: '#section' };
    const history = { state: { filmDetail: 1 }, replaceState: vi.fn() };
    replaceShareSearch(location, history, '');
    expect(history.replaceState).not.toHaveBeenCalled();
    replaceShareSearch(location, history, '?date=2026-11-27');
    expect(history.replaceState).toHaveBeenCalledWith(
      history.state,
      '',
      '/development/?date=2026-11-27#section'
    );
  });

  it('recognizes standalone mode from its native and media-query indicators', () => {
    expect(isHomeScreenApp({})).toBe(false);
    expect(isHomeScreenApp({ standalone: true })).toBe(true);
    expect(isHomeScreenApp({ displayStandalone: true })).toBe(true);
  });

  it('allows the exact archive boundary', () => {
    const boundary: CalDate = { year: 2026, month: 1, day: 1 };
    expect(boot(ticketSearch(boundary, 'US')).date).toEqual(boundary);
  });
});
