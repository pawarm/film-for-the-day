import { CREDIT_FIELDS } from './engine/creditFields';
import type { CalDate } from './engine/calendar';
import { collect } from './engine/pick';
import { HOME_REGION_OPTIONS, type HomeRegion } from './engine/region';
import { NEARBY_DAYS, wildcard } from './engine/schedule';
import { SharedCache } from './engine/storage';
import type { FilmCacheRecord, ImportedTitle, PickResult, TitleRecord } from './engine/types';
import type { ShareState } from './urlState';

/** Where a shared film's load stands, reported as each part arrives. */
export interface SharedFilmProgress {
  /** What's known so far: null until the title and premieres arrive. */
  film: TitleRecord | null;
  /** Parts still on their way: names of the director and cast, and more dates. */
  pending: { credits: boolean; facts: boolean };
}

/** People in the credits whose birth and death dates aren't saved yet. */
function missingPeople(
  rec: FilmCacheRecord,
  cache: SharedCache
): { nconsts: string[]; qids: string[] } {
  const nconsts = new Set<string>();
  const qids = new Set<string>();
  for (const p of CREDIT_FIELDS.flatMap((f) => rec[f] || [])) {
    if (p.nconst) {
      if (!cache.personByNconst(p.nconst)) nconsts.add(p.nconst);
    } else if (p.qid && !cache.people[p.qid]) {
      qids.add(p.qid);
    }
  }
  return { nconsts: [...nconsts], qids: [...qids] };
}

/**
 * Fetches one film's dates from Wikidata, for a link whose list isn't in this
 * browser, and reports each part as it lands so the card can fill in: the
 * title and premieres, the credits, the subjects, then the people's birthdays.
 * Unlike a list build, the parts run side by side, nobody waits between them,
 * and Wikidata's brief errors are retried sooner. A complete result is saved like any list's facts, so a second visit is
 * instant. Null when Wikidata has nothing for it, or it is a TV series.
 */
export async function loadSharedFilm(
  id: string,
  onProgress: (progress: SharedFilmProgress) => void,
  signal?: AbortSignal
): Promise<TitleRecord | null> {
  // The list builder and Wikidata client load on demand, as for the Lists page.
  const [{ buildOneRecord }, wikidata] = await Promise.all([
    import('./engine/build'),
    import('./engine/wikidata'),
  ]);
  const cache = await SharedCache.load();
  const title: ImportedTitle & { id: string } = {
    position: 1,
    id,
    title: id,
    original_title: id,
    type: 'movie',
    source: 'shared_link',
  };

  // Someone is looking at the card: retry Wikidata's brief errors sooner.
  const quick = { signal, quick: true };
  const cached = cache.films[id];
  const rec = cached ?? wikidata.emptyFilmRecord(id);
  const out = { [id]: rec };
  const got = { core: !!cached, credits: !!cached, subjects: !!cached, people: false };

  const build = () =>
    got.core && !rec.is_series ? buildOneRecord(title, rec, cache.people) : null;
  const report = () =>
    onProgress({
      film: build(),
      pending: { credits: !got.credits, facts: !got.subjects || !got.people },
    });

  const fetchPeople = async () => {
    const { nconsts, qids } = missingPeople(rec, cache);
    await Promise.all([
      nconsts.length > 0 &&
        wikidata.fetchPeople(nconsts, signal, true).then((part) => {
          Object.assign(cache.people, part);
          for (const n of nconsts) {
            cache.people[n] ??= {
              nconst: n,
              qid: null,
              name: null,
              birth: null,
              death: null,
              unmatched: true,
            };
          }
        }),
      qids.length > 0 &&
        wikidata.fetchPeopleByQid(qids, signal, true).then((part) => {
          Object.assign(cache.people, part);
          for (const q of qids) {
            cache.people[q] ??= {
              qid: q,
              nconst: null,
              name: null,
              birth: null,
              death: null,
              unmatched: true,
            };
          }
        }),
    ]);
    got.people = true;
    report();
  };

  let complete = true;
  if (cached) {
    report();
    await fetchPeople();
  } else {
    report();
    const parts = await Promise.allSettled([
      wikidata.fetchFilmCore([id], out, quick).then(() => {
        got.core = true;
        report();
      }),
      wikidata.fetchFilmCredits([id], out, quick).then(() => {
        got.credits = true;
        report();
        return fetchPeople();
      }),
      // Genres feed the themed days, so they count with the subjects.
      Promise.all([
        wikidata.fetchFilmSubjects([id], out, quick),
        wikidata.fetchFilmDetails([id], out, quick),
      ]).then(() => {
        got.subjects = true;
        report();
      }),
    ]);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    // Without the title and premieres there is no card; the rest only adds to it.
    if (parts[0].status === 'rejected') throw parts[0].reason;
    complete = parts.every((p) => p.status === 'fulfilled');
  }

  // A partial record is shown but not saved, so the next visit tries again.
  if (complete) {
    cache.films[id] = rec;
    await cache.save();
  }
  return build();
}

/**
 * The shared film's pick for the day. Your home country comes first; if none of
 * its dates count there (the sender's own premiere, say), the other countries
 * are tried, so the card still says why it was shared. Empty when the film has
 * nothing on or near the day at all.
 */
export function sharedFilmPicks(
  film: TitleRecord,
  on: CalDate,
  home: HomeRegion,
  fallback?: ShareState['fallback']
): PickResult[] {
  if (fallback === 'wildcard') return [wildcard(film)];
  const regions = [home, ...HOME_REGION_OPTIONS.map((o) => o.id).filter((r) => r !== home)];
  let nearby: PickResult | undefined;
  for (const region of regions) {
    const [pick] = collect([film], on, fallback === 'nearby' ? NEARBY_DAYS : 0, region);
    if (pick?.has_exact) return [pick];
    nearby ??= pick;
  }
  return nearby ? [{ ...nearby, kind: 'nearby' }] : [];
}
