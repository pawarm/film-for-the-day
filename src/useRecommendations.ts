import { useCallback, useMemo } from 'react';
import type { CalDate } from './engine/calendar';
import { collectionScheduleFilms } from './engine/collectionSchedule';
import type { HomeRegion } from './engine/region';
import { createSchedule, schedulePicks } from './engine/schedule';
import type { StoredList } from './engine/storage';
import { withCurrentCalendarNames } from './engine/themed';
import { withoutSeries } from './engine/titleTypes';
import type { SuggestionFeedback } from './prefs';
import { rememberedPicks } from './rememberedPicks';

interface RecommendationOptions {
  activeList: StoredList;
  collection: StoredList | null;
  includeCollection: boolean;
  homeRegion: HomeRegion;
  sharedTicketHome: HomeRegion | null;
  seenFilms: Readonly<Record<string, string>>;
  feedback: Readonly<Record<string, SuggestionFeedback>>;
}

export function useRecommendations({
  activeList,
  collection,
  includeCollection,
  homeRegion,
  sharedTicketHome,
  seenFilms,
  feedback,
}: RecommendationOptions) {
  const excludedFilms = useMemo(() => {
    const excluded: Record<string, string> = Object.assign(Object.create(null), seenFilms);
    for (const [id, entry] of Object.entries(feedback)) {
      if (entry.choice === 'dismissed') excluded[id] = entry.title;
    }
    return excluded;
  }, [seenFilms, feedback]);

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(() => {
    const films = activeList.dataset?.titles ?? [];
    return activeList.isBuiltin
      ? collectionScheduleFilms(films, homeRegion)
      : withCurrentCalendarNames(withoutSeries(films).films);
  }, [activeList, homeRegion]);
  const collectionTitles = useMemo(
    () =>
      collection === activeList
        ? titles
        : collectionScheduleFilms(collection?.dataset?.titles ?? [], homeRegion),
    [collection, activeList, titles, homeRegion]
  );

  // Precomputed collection picks and remembered personal picks avoid rebuilding past years.
  const ownSchedule = useMemo(() => {
    if (activeList.isBuiltin || !titles.length) {
      return createSchedule(titles, homeRegion, activeList.schedulePicks?.[homeRegion]);
    }
    const { known, remember } = rememberedPicks(titles, homeRegion);
    return createSchedule(titles, homeRegion, known, remember);
  }, [titles, homeRegion, activeList.isBuiltin, activeList.schedulePicks]);
  const collectionSchedule = useMemo(
    () =>
      collection === activeList
        ? ownSchedule
        : createSchedule(collectionTitles, homeRegion, collection?.schedulePicks?.[homeRegion]),
    [collection, activeList, ownSchedule, collectionTitles, homeRegion]
  );
  const ticketSchedule = useMemo(() => {
    if (!sharedTicketHome || sharedTicketHome === homeRegion) return collectionSchedule;
    return createSchedule(
      collectionScheduleFilms(collection?.dataset?.titles ?? [], sharedTicketHome),
      sharedTicketHome,
      collection?.schedulePicks?.[sharedTicketHome]
    );
  }, [sharedTicketHome, homeRegion, collection, collectionSchedule]);

  const getRecommendations = useCallback(
    (date: CalDate) => {
      const own = ownSchedule.day(date);
      const personal = schedulePicks(own, excludedFilms);
      const mayUseCollection = !activeList.isBuiltin && includeCollection;
      // The collection fills a gap in the personal list before an undated personal wildcard.
      const preferCollection =
        mayUseCollection && (!personal.length || personal[0].kind === 'wildcard');
      const fallback = preferCollection ? collectionSchedule.day(date) : undefined;
      const available = schedulePicks(fallback, excludedFilms);
      const usingCollection = preferCollection && (!collection || available.length > 0);
      const picks = usingCollection ? available : personal;
      const exhausted = !picks.length && Boolean(own?.pick || fallback?.pick);
      const dismissedPicks =
        exhausted &&
        [own, fallback].some((day) =>
          [day?.pick, ...(day?.candidates ?? [])].some(
            (pick) => pick && feedback[pick.film.id]?.choice === 'dismissed'
          )
        );
      return { picks, usingCollection, exhausted, dismissedPicks };
    },
    [
      ownSchedule,
      collectionSchedule,
      collection,
      activeList.isBuiltin,
      includeCollection,
      excludedFilms,
      feedback,
    ]
  );

  const hasMatch = useCallback(
    (date: CalDate) => {
      if (activeList.isBuiltin || !includeCollection)
        return ownSchedule.hasMatch(date, excludedFilms);
      // A personal wildcard waits for the collection when it failed to load.
      if (!collection) return getRecommendations(date).picks.length > 0;
      return (
        ownSchedule.hasMatch(date, excludedFilms) ||
        collectionSchedule.hasMatch(date, excludedFilms)
      );
    },
    [
      activeList.isBuiltin,
      includeCollection,
      ownSchedule,
      excludedFilms,
      collection,
      getRecommendations,
      collectionSchedule,
    ]
  );

  return {
    titles,
    collectionTitles,
    excludedFilms,
    ownSchedule,
    ticketSchedule,
    hasMatch,
    getRecommendations,
  };
}
