import { describe, expect, it } from 'vitest';
import {
  buildShareSearch,
  isHomeScreenApp,
  liveShareSearch,
  parseBootSearch,
  parseShareSearch,
  replaceShareSearch,
  shareHref,
} from './urlState';

describe('share URL state', () => {
  it('parses date and list from the query string', () => {
    expect(parseShareSearch('?date=2026-11-27&list=watchlist')).toEqual({
      date: { year: 2026, month: 11, day: 27 },
      list: 'watchlist',
      fingerprint: null,
      film: null,
    });
  });

  it('accepts a query without a leading ? and lowercases the list name', () => {
    expect(parseShareSearch('date=1942-11-26&list=Sample')).toEqual({
      date: { year: 1942, month: 11, day: 26 },
      list: 'sample',
      fingerprint: null,
      film: null,
    });
  });

  it('ignores an invalid date and a junk list name', () => {
    expect(parseShareSearch('?date=not-a-date&list=../etc')).toEqual({
      date: null,
      list: null,
      fingerprint: null,
      film: null,
    });
    expect(parseShareSearch('?date=2026-13-40&list=ok')).toEqual({
      date: null,
      list: 'ok',
      fingerprint: null,
      film: null,
    });
    expect(parseShareSearch('?date=2027-02-29').date).toBeNull();
  });

  it('opens a home-screen app on today, even if the icon still holds a date', () => {
    expect(parseBootSearch('?date=2026-11-27&v=aqhg11&film=tt0074958', true)).toEqual({
      date: null,
      list: null,
      fingerprint: null,
      film: null,
    });
  });

  it('ignores a film in the query when there is no day', () => {
    expect(parseBootSearch('?v=aqhg11&film=tt0074958')).toEqual({
      date: null,
      list: null,
      fingerprint: 'aqhg11',
      film: null,
    });
  });

  it('keeps a dated link’s film in a browser tab', () => {
    expect(
      parseBootSearch('?date=2026-11-27&film=tt0074958', false, { year: 2026, month: 12, day: 3 })
    ).toMatchObject({
      date: { year: 2026, month: 11, day: 27 },
      film: 'tt0074958',
    });
  });

  it('accepts the archive boundary and discards links before it, including their films', () => {
    const today = { year: 2027, month: 5, day: 31 };
    const open = (date: string) =>
      parseBootSearch(`?date=${date}&list=watchlist&v=aqhg11&film=tt0074958`, false, today);

    expect(open('2026-05-31').film).toBe('tt0074958');
    expect(open('2026-05-30')).toEqual({
      date: null,
      list: null,
      fingerprint: null,
      film: null,
    });
  });

  it('starts the archive on January 1, 2026', () => {
    const today = { year: 2026, month: 3, day: 1 };
    expect(parseBootSearch('?date=2025-12-31', false, today).date).toBeNull();
    expect(parseBootSearch('?date=2026-01-01', false, today).date).toEqual({
      year: 2026,
      month: 1,
      day: 1,
    });
  });

  it('treats iOS standalone and display-mode: standalone as the home-screen app', () => {
    expect(isHomeScreenApp({ standalone: true })).toBe(true);
    expect(isHomeScreenApp({ displayStandalone: true })).toBe(true);
    expect(isHomeScreenApp({})).toBe(false);
  });

  it('reads the list fingerprint and the film, and drops malformed ones', () => {
    expect(parseShareSearch('?date=2026-11-28&list=watchlist&v=3F9A&film=tt4686844')).toMatchObject(
      {
        fingerprint: '3f9a',
        film: 'tt4686844',
      }
    );
    expect(parseShareSearch('?list=watchlist&v=<b>&film=nm0000001')).toMatchObject({
      fingerprint: null,
      film: null,
    });
  });

  it('adds the fingerprint and film after the day, and leaves the list name out', () => {
    expect(
      buildShareSearch(
        { year: 2026, month: 11, day: 28 },
        {
          fingerprint: '3f9a',
          film: 'tt4686844',
        }
      )
    ).toBe('?date=2026-11-28&v=3f9a&film=tt4686844');
    expect(buildShareSearch({ year: 2026, month: 11, day: 28 }, { film: null })).toBe(
      '?date=2026-11-28'
    );
  });

  it('builds a stable query with date first', () => {
    expect(buildShareSearch({ year: 2026, month: 3, day: 31 })).toBe('?date=2026-03-31');
  });

  it('leaves the date out of the address bar on today', () => {
    const today = { year: 2026, month: 12, day: 1 };
    expect(liveShareSearch(today, today, { fingerprint: 'aqhg11', film: 'tt0074958' })).toBe('');
    expect(
      liveShareSearch({ year: 2026, month: 11, day: 27 }, today, {
        fingerprint: 'aqhg11',
        film: 'tt0074958',
      })
    ).toBe('?date=2026-11-27&v=aqhg11&film=tt0074958');
  });

  it('builds an absolute permalink from the current location', () => {
    expect(
      shareHref(
        { origin: 'https://example.github.io', pathname: '/film-for-the-day/', hash: '' },
        { year: 2026, month: 12, day: 25 }
      )
    ).toBe('https://example.github.io/film-for-the-day/?date=2026-12-25');
  });

  it('replaces the query without dropping the path or hash', () => {
    const urls: string[] = [];
    replaceShareSearch(
      { pathname: '/film-for-the-day/', search: '', hash: '#card' },
      { replaceState: (_data, _unused, url) => urls.push(url) },
      '?date=2026-11-27&v=3f9a'
    );
    expect(urls).toEqual(['/film-for-the-day/?date=2026-11-27&v=3f9a#card']);
  });

  it('does not replace when the query is already current', () => {
    const urls: string[] = [];
    replaceShareSearch(
      { pathname: '/', search: '?date=2026-11-27&v=3f9a', hash: '' },
      { replaceState: (_data, _unused, url) => urls.push(url) },
      '?date=2026-11-27&v=3f9a'
    );
    expect(urls).toEqual([]);
  });

  it('can clear the query', () => {
    const urls: string[] = [];
    replaceShareSearch(
      { pathname: '/film-for-the-day/', search: '?date=2026-12-01', hash: '' },
      { replaceState: (_data, _unused, url) => urls.push(url) },
      ''
    );
    expect(urls).toEqual(['/film-for-the-day/']);
  });
});
