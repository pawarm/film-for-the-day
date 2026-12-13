import storyOverrideJson from '../../data/overrides/story_dates.json';
import { isDay, mmdd } from './dateEntry';
import { fmtDmy } from './calendar';
import type { DateEntry, SubjectFact } from './types';

/** Story and historical dates: curated ones, or what Wikidata's subjects say. */

const GENERIC_SUBJECT_RE =
  /^(world\s+war\s*(i{1,2}|1|2|one|two)|pierwsza\s+wojna\s+światowa|druga\s+wojna\s+światowa|ww[i1]{1,2}|cold\s+war|wojna\s+korea[nń]ska|vietnam\s+war|contemporary\s+(era|history|times)|modern\s+(era|times|history)|middle\s+ages|średniowiecze|\d{1,2}(st|nd|rd|th)\s+century|[xvi]+\s+wiek|\d{4}s|lata\s+\d{2})$/i;
const DECADE_RE = /^\d{3}0s$|^\d{4}s$|^lata\s+\d{2}/i;

export function loadStoryOverrides(): Record<string, DateEntry[]> {
  const raw =
    (storyOverrideJson as { titles?: Record<string, { dates?: DateEntry[] } | DateEntry[]> })
      .titles || {};
  const out: Record<string, DateEntry[]> = {};
  for (const [tid, rec] of Object.entries(raw)) {
    if (Array.isArray(rec)) {
      out[tid] = rec;
    } else if (rec && Array.isArray(rec.dates)) {
      out[tid] = rec.dates;
    }
  }
  return out;
}

function storyKey(item: Pick<DateEntry, 'date' | 'holiday_name' | 'description'>): string {
  return `${item.date ?? ''}|${item.holiday_name ?? ''}|${item.description ?? ''}`;
}

/** Lines that name a home, keyed so a list built before that still hides them. */
let regionIndex: Map<string, string[]> | null = null;

function storyRegionIndex(): Map<string, string[]> {
  if (regionIndex) return regionIndex;
  regionIndex = new Map();
  for (const dates of Object.values(loadStoryOverrides())) {
    for (const item of dates) {
      if (item.regions?.length) regionIndex.set(storyKey(item), [...item.regions]);
    }
  }
  return regionIndex;
}

/**
 * Homes a hand-written line is for, or null when it is for everyone. A list
 * built before the line named them still finds the same line in the file.
 */
export function storyRegionsFor(item: DateEntry): string[] | null {
  if (item.source === 'calendar') return null;
  if (item.regions?.length) return item.regions;
  return storyRegionIndex().get(storyKey(item)) ?? null;
}

function isGenericSubject(label?: string | null): boolean {
  const lab = (label || '').trim();
  if (!lab) return true;
  if (GENERIC_SUBJECT_RE.test(lab) || DECADE_RE.test(lab)) return true;
  if (/\d{1,2}(st|nd|rd|th)\s+century/i.test(lab)) return true;
  const specific =
    /\b(battle|bitwa|massacre|masakra|assassination|zamach|landing|sinking|zatonięcie|raid|offensive)\b/i.test(
      lab
    );
  if (/\b(century|wiek|decade|millennium|era)\b/i.test(lab) && !/\d{4}-\d{2}-\d{2}/.test(lab)) {
    if (!specific) return true;
  }
  if (
    /\b(civil\s+war|world\s+war|cold\s+war|wojna(\s+secesyjna|\s+światowa)?|conflict|wojna)\b/i.test(
      lab
    )
  ) {
    if (!specific) return true;
  }
  return false;
}

export function autoStoryDates(subjects: SubjectFact[]): DateEntry[] {
  const out: DateEntry[] = [];
  for (const s of subjects || []) {
    const label = s.label || '';
    if (isGenericSubject(label)) continue;
    const point = s.point;
    if (!isDay(point)) continue;
    if (point.month === 1 && point.day === 1) continue;
    const start = s.start;
    const end = s.end;
    if (
      start &&
      end &&
      start.year !== null &&
      start.year !== undefined &&
      end.year !== null &&
      end.year !== undefined
    ) {
      if (Math.trunc(end.year) - Math.trunc(start.year) > 1) continue;
    }
    const kind = s.rel === 'set_in_period' || s.rel === 'narrative_universe' ? 'story' : 'event';
    const desc = `Wikidata subject / event: ${label} (${fmtDmy(point.day, point.month, point.year)}).`;
    out.push({
      date: mmdd(point.month, point.day),
      year: point.year,
      kind,
      description: desc,
      person: null,
      confidence: 'medium',
      source: 'wikidata',
      subject_qid: s.qid || null,
    });
  }
  return out;
}
