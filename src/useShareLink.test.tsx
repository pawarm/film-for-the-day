// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { type CalDate, formatIsoDate, todayCalDate } from './engine/calendar';
import type { StoredList } from './engine/storage';
import { listFingerprint } from './linkedList';
import * as sharedFilm from './sharedFilm';
import { useShareLink } from './useShareLink';

// A link to someone else's list must not reach Wikidata in these tests.
vi.mock('./sharedFilm', () => ({
  loadSharedFilm: vi.fn(() => new Promise(() => {})),
  sharedFilmPicks: vi.fn(() => []),
}));

const DAY: CalDate = { year: 2026, month: 11, day: 28 };
const TITLES = [{ id: 'tt0113277', title: 'Heat' }];
const FINGERPRINT = listFingerprint(TITLES);

function list(): StoredList {
  return { name: 'sample', titles: TITLES, dataset: null, updatedAt: '2026-11-28' };
}

function Harness({ lead, date = DAY }: { lead: string | null; date?: CalDate }) {
  const { shareUrl } = useShareLink({
    boot: { date: DAY, list: 'sample', fingerprint: null, film: 'tt0113277' },
    bootIso: '2026-11-28',
    list: list(),
    loaded: true,
    selectedDate: date,
    homeRegion: 'WORLD',
    leadFilm: lead,
  });
  return <a href={shareUrl}>Copy link</a>;
}

function searchOf(href: string): string {
  return new URL(href).search;
}

afterEach(() => {
  cleanup();
});

describe('the film in the address bar', () => {
  it('writes the lead film into the query, and Copy link uses that URL', () => {
    window.history.replaceState(null, '', '/film/?date=2026-11-28&list=sample#card');
    render(<Harness lead="tt0113277" />);
    const expected = `?date=2026-11-28&v=${FINGERPRINT}&film=tt0113277`;
    expect(window.location.search).toBe(expected);
    expect(window.location.hash).toBe('#card');
    expect(searchOf(screen.getByRole('link', { name: 'Copy link' }).getAttribute('href')!)).toBe(
      expected
    );
  });

  it('follows the film the card changes to', () => {
    window.history.replaceState(null, '', '/');
    const view = render(<Harness lead="tt0113277" />);
    view.rerender(<Harness lead="tt0110912" />);
    expect(window.location.search).toBe(`?date=2026-11-28&v=${FINGERPRINT}&film=tt0110912`);
    expect(
      searchOf(screen.getByRole('link', { name: 'Copy link' }).getAttribute('href')!)
    ).toContain('film=tt0110912');
  });

  it('drops the film on a day with none, and follows the day', () => {
    window.history.replaceState(null, '', '/?film=tt0113277');
    render(<Harness lead={null} date={{ year: 2026, month: 11, day: 29 }} />);
    expect(window.location.search).toBe(`?date=2026-11-29&v=${FINGERPRINT}`);
  });

  it('leaves the date out of the address bar on today, and Copy link still names it', () => {
    const today = todayCalDate();
    window.history.replaceState(null, '', `/?date=${formatIsoDate(today)}&film=tt0113277`);
    render(<Harness lead="tt0113277" date={today} />);
    expect(window.location.search).toBe('');
    expect(searchOf(screen.getByRole('link', { name: 'Copy link' }).getAttribute('href')!)).toBe(
      `?date=${formatIsoDate(today)}&v=${FINGERPRINT}&film=tt0113277`
    );
  });

  it('leaves a shared film’s link as it arrived', () => {
    window.history.replaceState(null, '', '/?date=2026-11-28&list=theirs&v=abc&film=tt0468569');
    render(<SharedHarness />);
    expect(window.location.search).toBe('?date=2026-11-28&list=theirs&v=abc&film=tt0468569');
    expect(screen.getByRole('link', { name: 'Copy link' }).getAttribute('href')).toBe(
      window.location.href
    );
  });

  it('writes your list back when the shared film never takes the card', async () => {
    vi.mocked(sharedFilm.loadSharedFilm).mockResolvedValueOnce(null);
    window.history.replaceState(null, '', '/?date=2026-11-28&list=theirs&v=abc&film=tt0468569');
    render(<SharedHarness />);
    await waitFor(() => {
      expect(window.location.search).toBe(`?date=2026-11-28&v=${FINGERPRINT}&film=tt0113277`);
    });
  });
});

/** A link whose list is not the one on screen. */
function SharedHarness() {
  const { shareUrl } = useShareLink({
    boot: { date: DAY, list: 'theirs', fingerprint: 'abc', film: 'tt0468569' },
    bootIso: '2026-11-28',
    list: list(),
    loaded: true,
    selectedDate: DAY,
    homeRegion: 'WORLD',
    leadFilm: 'tt0113277',
  });
  return <a href={shareUrl}>Copy link</a>;
}
