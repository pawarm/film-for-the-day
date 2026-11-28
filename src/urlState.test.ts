import { describe, expect, it } from 'vitest';
import { buildShareSearch, parseShareSearch, replaceShareSearch, shareHref } from './urlState';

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

  it('ignores an invalid date and a junk list name, keeping the date as it came', () => {
    expect(parseShareSearch('?date=not-a-date&list=../etc')).toEqual({
      date: null,
      list: null,
      fingerprint: null,
      film: null,
      unreadDate: 'not-a-date',
    });
    expect(parseShareSearch('?date=2026-13-40&list=ok')).toEqual({
      date: null,
      list: 'ok',
      fingerprint: null,
      film: null,
      unreadDate: '2026-13-40',
    });
    expect(parseShareSearch('?date=2027-02-29').unreadDate).toBe('2027-02-29');
  });

  it('has no unread date when the date is fine or absent', () => {
    expect(parseShareSearch('?date=2028-02-29').unreadDate).toBeUndefined();
    expect(parseShareSearch('?list=sample').unreadDate).toBeUndefined();
    expect(parseShareSearch('?date=').unreadDate).toBeUndefined();
  });

  it('reads the list fingerprint and the film, and drops malformed ones', () => {
    expect(parseShareSearch('?date=2026-11-28&list=watchlist&v=3F9A&film=tt4686844')).toMatchObject({
      fingerprint: '3f9a',
      film: 'tt4686844',
    });
    expect(parseShareSearch('?list=watchlist&v=<b>&film=nm0000001')).toMatchObject({
      fingerprint: null,
      film: null,
    });
  });

  it('adds the fingerprint and film after the day and list', () => {
    expect(
      buildShareSearch({ year: 2026, month: 11, day: 28 }, 'watchlist', {
        fingerprint: '3f9a',
        film: 'tt4686844',
      })
    ).toBe('?date=2026-11-28&list=watchlist&v=3f9a&film=tt4686844');
    expect(buildShareSearch({ year: 2026, month: 11, day: 28 }, 'watchlist', { film: null })).toBe(
      '?date=2026-11-28&list=watchlist'
    );
  });

  it('builds a stable query with date first', () => {
    expect(buildShareSearch({ year: 2026, month: 3, day: 31 }, 'sample')).toBe(
      '?date=2026-03-31&list=sample'
    );
  });

  it('builds an absolute permalink from the current location', () => {
    expect(
      shareHref(
        { origin: 'https://example.github.io', pathname: '/film-for-the-day/', hash: '' },
        { year: 2026, month: 12, day: 25 },
        'watchlist'
      )
    ).toBe('https://example.github.io/film-for-the-day/?date=2026-12-25&list=watchlist');
  });

  it('replaces the query without dropping the path or hash', () => {
    const urls: string[] = [];
    replaceShareSearch(
      { pathname: '/film-for-the-day/', search: '', hash: '#card' },
      { replaceState: (_data, _unused, url) => urls.push(url) },
      '?date=2026-11-27&list=sample'
    );
    expect(urls).toEqual(['/film-for-the-day/?date=2026-11-27&list=sample#card']);
  });

  it('does not replace when the query is already current', () => {
    const urls: string[] = [];
    replaceShareSearch(
      { pathname: '/', search: '?date=2026-11-27&list=sample', hash: '' },
      { replaceState: (_data, _unused, url) => urls.push(url) },
      '?date=2026-11-27&list=sample'
    );
    expect(urls).toEqual([]);
  });
});
