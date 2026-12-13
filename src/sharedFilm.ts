import type { CalDate } from './engine/calendar';
import { collect } from './engine/pick';
import { HOME_REGION_OPTIONS, type HomeRegion } from './engine/region';
import { NEARBY_DAYS, wildcard } from './engine/schedule';
import type { PickResult, TitleRecord } from './engine/types';
import type { ShareState } from './urlState';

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
