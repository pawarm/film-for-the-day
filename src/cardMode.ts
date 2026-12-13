import { leadOf } from './cardContent';
import { formatIsoDate, type CalDate } from './engine/calendar';
import type { HomeRegion } from './engine/region';
import type { PickResult } from './engine/types';
import type { OpenedFilm } from './useDailyReveal';
import { liveShareSearch, ticketSearch } from './urlState';
import type { WatchedDay } from './watchHistory';

/**
 * What the card shows, strongest first:
 * - ticket: a friend's sealed ticket, on its own day and in their home country
 * - watched: the film you watched that day
 * - opened: today's film you already opened, kept while you look around
 * - linked: the film a link opened the page on, on that link's day
 * - live: the day's picks
 */
type CardMode = 'ticket' | 'watched' | 'opened' | 'linked' | 'live';

export interface CardModeInput {
  date: CalDate;
  today: CalDate;
  homeRegion: HomeRegion;
  /** The home of a friend's sealed ticket, while you are on its day. */
  ticketHome: HomeRegion | null;
  ticketPick: PickResult | null | undefined;
  completedDay: WatchedDay | undefined;
  /** A linked film the page opened on, on that link's day, not already watched. */
  browsingLinkedFilm: boolean;
  /** The home named in that link, if any. */
  linkHome: HomeRegion | null | undefined;
  openedFilm: OpenedFilm | null;
  excludedFilms: Record<string, string>;
  /** The day's picks, with a chosen film first. */
  picks: PickResult[];
  /** The lead of the day's own picks, before any linked film. */
  ownLeadId: string | undefined;
  /** The name of the list the day's picks come from. */
  listName: string;
  /** How the card names that list, if it names one. */
  listSource: string | undefined;
  /** True while the built-in collection is the active list. */
  onCollection: boolean;
  /** The collection's own pick for the day, when it is the active list. */
  collectionLeadId: string | undefined;
}

export interface CardModeResult {
  mode: CardMode;
  picks: PickResult[];
  lead: PickResult | null;
  /** Today's opened film, when it is still on offer. Watched and ticket cards outrank it. */
  pinned: OpenedFilm | null;
  showingCompletion: boolean;
  linkedToday: boolean;
  /** Changes whenever the card should start afresh. */
  key: string;
  /** The list the card names as the film's source. */
  source: string | undefined;
  /** The link Copy shares: the film itself, or the day when there is none. */
  shareSearch: string;
  /** A link to the sealed ticket, when the card is one anyone can open the same way. */
  sealedSearch: string;
  /** What the address bar shows for this card. */
  addressSearch: string;
}

export function cardMode(input: CardModeInput): CardModeResult {
  const {
    date,
    today,
    homeRegion,
    ticketHome,
    completedDay,
    browsingLinkedFilm,
    openedFilm,
    excludedFilms,
  } = input;
  const iso = formatIsoDate(date);
  const isToday = iso === formatIsoDate(today);
  const displayHome = ticketHome ?? homeRegion;

  const showingCompletion = Boolean(completedDay && !ticketHome && !browsingLinkedFilm);
  const pinned =
    isToday && openedFilm && !browsingLinkedFilm && !excludedFilms[openedFilm.pick.film.id]
      ? openedFilm
      : null;

  let mode: CardMode;
  let picks: PickResult[];
  if (ticketHome) {
    mode = 'ticket';
    picks = input.ticketPick ? [input.ticketPick] : [];
  } else if (showingCompletion && completedDay) {
    mode = 'watched';
    picks = [completedDay.pick];
  } else if (pinned) {
    mode = 'opened';
    picks = [pinned.pick];
  } else {
    mode = browsingLinkedFilm ? 'linked' : 'live';
    picks = input.picks;
  }

  const lead = leadOf(picks);
  const leadId = lead?.film.id ?? null;

  // A ticket, or a linked film that isn't the day's own pick, comes from someone else's list.
  const liveSource =
    ticketHome || (browsingLinkedFilm && leadId !== input.ownLeadId) ? undefined : input.listSource;
  const source = pinned && !ticketHome ? pinned.source : liveSource;

  const shareHome = browsingLinkedFilm ? (input.linkHome ?? homeRegion) : displayHome;
  const namedSearch = lead ? ticketSearch(date, shareHome, lead) : '';
  const sealedSearch =
    ticketHome || (input.onCollection && leadId === input.collectionLeadId)
      ? ticketSearch(date, displayHome)
      : '';
  const addressSearch = ticketHome
    ? sealedSearch
    : browsingLinkedFilm
      ? namedSearch
      : liveShareSearch(date, today, showingCompletion ? (leadId ?? undefined) : undefined);

  const keySource = showingCompletion
    ? 'watched'
    : ticketHome || browsingLinkedFilm
      ? 'shared'
      : input.listName;

  return {
    mode,
    picks,
    lead,
    pinned,
    showingCompletion,
    linkedToday: isToday && browsingLinkedFilm,
    key: `${keySource}|${iso}|${displayHome}`,
    source,
    shareSearch: namedSearch || `?date=${iso}`,
    sealedSearch,
    addressSearch,
  };
}
