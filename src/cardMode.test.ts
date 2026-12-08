import { describe, expect, it } from 'vitest';
import { cardMode, type CardModeInput } from './cardMode';
import type { PickResult } from './engine/types';
import { ticketSearch } from './urlState';
import type { WatchedDay } from './watchHistory';

const today = { year: 2026, month: 12, day: 8 };
const lastWeek = { year: 2026, month: 12, day: 1 };

const pick = (id: string, title = id): PickResult => ({
  film: { id, title, year: 2000, dates: [] },
  score: 1,
  reasons: [],
  has_exact: true,
  kind: 'exact',
});

const dayPick = pick('tt-day', 'Day Film');
const otherPick = pick('tt-other', 'Other Film');
const ticketPick = pick('tt-ticket', 'Ticket Film');
const watched: WatchedDay = {
  kind: 'watched-day',
  version: 1,
  date: '2026-12-08',
  watchedAt: 0,
  pick: pick('tt-watched', 'Watched Film'),
  source: 'Your list',
  shareUrl: '',
};
const opened = { pick: pick('tt-opened', 'Opened Film'), source: 'Opened from', shareUrl: '' };

function input(overrides: Partial<CardModeInput> = {}): CardModeInput {
  return {
    date: today,
    today,
    homeRegion: 'PL',
    ticketHome: null,
    ticketPick: null,
    completedDay: undefined,
    browsingLinkedFilm: false,
    linkHome: null,
    openedFilm: null,
    excludedFilms: {},
    picks: [dayPick, otherPick],
    ownLeadId: dayPick.film.id,
    listName: 'Your list',
    listSource: 'Your list',
    onCollection: false,
    collectionLeadId: undefined,
    ...overrides,
  };
}

describe('cardMode', () => {
  it('shows the day’s picks by default', () => {
    const card = cardMode(input());
    expect(card.mode).toBe('live');
    expect(card.picks).toEqual([dayPick, otherPick]);
    expect(card.lead).toBe(dayPick);
    expect(card.source).toBe('Your list');
    expect(card.key).toBe('Your list|2026-12-08|PL');
    expect(card.shareSearch).toBe(ticketSearch(today, 'PL', dayPick));
    expect(card.addressSearch).toBe('');
    expect(card.sealedSearch).toBe('');
  });

  it('puts an earlier day in the address bar', () => {
    expect(cardMode(input({ date: lastWeek })).addressSearch).toBe('?date=2026-12-01');
  });

  it('shares the day itself when it has no film', () => {
    const card = cardMode(input({ picks: [] }));
    expect(card.lead).toBeNull();
    expect(card.shareSearch).toBe('?date=2026-12-08');
  });

  it('keeps today’s opened film on the card', () => {
    const card = cardMode(input({ openedFilm: opened }));
    expect(card.mode).toBe('opened');
    expect(card.picks).toEqual([opened.pick]);
    expect(card.pinned).toBe(opened);
    expect(card.source).toBe('Opened from');
  });

  it('lets an opened film go once it is hidden or watched, or on another day', () => {
    const hidden = { [opened.pick.film.id]: 'Opened Film' };
    expect(cardMode(input({ openedFilm: opened, excludedFilms: hidden })).mode).toBe('live');
    expect(cardMode(input({ openedFilm: opened, date: lastWeek })).mode).toBe('live');
  });

  it('shows the watched film over an opened one', () => {
    const card = cardMode(input({ completedDay: watched, openedFilm: opened }));
    expect(card.mode).toBe('watched');
    expect(card.picks).toEqual([watched.pick]);
    expect(card.showingCompletion).toBe(true);
    expect(card.key).toBe('watched|2026-12-08|PL');
  });

  it('names the watched film in the address bar on an earlier day', () => {
    const card = cardMode(input({ completedDay: watched, date: lastWeek }));
    expect(card.addressSearch).toBe('?date=2026-12-01&film=tt-watched');
  });

  it('shows a linked film over a watched or opened one, from the link’s home', () => {
    const card = cardMode(
      input({
        browsingLinkedFilm: true,
        linkHome: 'US',
        completedDay: watched,
        openedFilm: opened,
        picks: [otherPick, dayPick],
      })
    );
    expect(card.mode).toBe('linked');
    expect(card.lead).toBe(otherPick);
    expect(card.showingCompletion).toBe(false);
    expect(card.pinned).toBeNull();
    expect(card.linkedToday).toBe(true);
    expect(card.key).toBe('shared|2026-12-08|PL');
    expect(card.shareSearch).toBe(ticketSearch(today, 'US', otherPick));
    expect(card.addressSearch).toBe(card.shareSearch);
  });

  it('names your list for a linked film only when it is also your day’s pick', () => {
    const own = cardMode(input({ browsingLinkedFilm: true }));
    expect(own.source).toBe('Your list');
    const other = cardMode(input({ browsingLinkedFilm: true, picks: [otherPick, dayPick] }));
    expect(other.source).toBeUndefined();
  });

  it('says a linked film is today’s only on its own day', () => {
    expect(cardMode(input({ browsingLinkedFilm: true, date: lastWeek })).linkedToday).toBe(false);
  });

  it('shows a friend’s sealed ticket over everything else', () => {
    const card = cardMode(
      input({
        ticketHome: 'US',
        ticketPick,
        completedDay: watched,
        openedFilm: opened,
        browsingLinkedFilm: true,
      })
    );
    expect(card.mode).toBe('ticket');
    expect(card.picks).toEqual([ticketPick]);
    expect(card.showingCompletion).toBe(false);
    expect(card.source).toBeUndefined();
    expect(card.key).toBe('shared|2026-12-08|US');
    expect(card.sealedSearch).toBe(ticketSearch(today, 'US'));
    expect(card.addressSearch).toBe(card.sealedSearch);
  });

  it('shows an empty ticket when the friend’s home has no film that day', () => {
    const card = cardMode(input({ ticketHome: 'GB', ticketPick: null }));
    expect(card.mode).toBe('ticket');
    expect(card.picks).toEqual([]);
    expect(card.lead).toBeNull();
  });

  it('offers a sealed link only for the collection’s own pick of the day', () => {
    const own = cardMode(input({ onCollection: true, collectionLeadId: dayPick.film.id }));
    expect(own.sealedSearch).toBe(ticketSearch(today, 'PL'));
    const hiddenPick = cardMode(input({ onCollection: true, collectionLeadId: 'tt-hidden' }));
    expect(hiddenPick.sealedSearch).toBe('');
    expect(cardMode(input({ onCollection: true, picks: [] })).sealedSearch).toBe('');
  });
});
