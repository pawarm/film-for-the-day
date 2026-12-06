import calendarData from '../../data/calendar/themed_days.json';
import type { DateEntry, SubjectFact, ThemedDay, ThemedMatch, ThemedMatchBy } from './types';

export function loadDefaultCalendar(): ThemedDay[] {
  const raw = calendarData as { days?: ThemedDay[] } | ThemedDay[];
  if (Array.isArray(raw)) return raw;
  return raw.days || [];
}

function norm(s?: string | null): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordHit(hay: string, kw: string): boolean {
  if (!kw) return false;
  // Unicode-aware word boundary equivalent to Python's (?<!\w)...(?!\w)
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(kw)}(?![\\p{L}\\p{N}_])`, 'iu');
  return pattern.test(hay);
}

type ThemedTitle = {
  id?: string | null;
  title?: string | null;
  title_pl?: string | null;
  original_title?: string | null;
  plot?: string | null;
  genres?: string[] | null;
};

/** How a Wikidata subject relates to the film, as a match: set then, about it, or showing it. */
function subjectMatchBy(rel: string): ThemedMatchBy {
  if (rel === 'set_in_period') return 'setting';
  if (rel === 'main_subject') return 'about';
  return 'features';
}

/** Strongest first, so a film set at Christmas says so rather than "it's a Christmas film". */
const SUBJECT_ORDER: Record<string, number> = { setting: 0, about: 1, features: 2 };

function bySubjectStrength(a: SubjectFact, b: SubjectFact): number {
  return SUBJECT_ORDER[subjectMatchBy(a.rel)] - SUBJECT_ORDER[subjectMatchBy(b.rel)];
}

/** The words of a subject that a day's names and keywords are looked for in. */
function subjectWords(s: SubjectFact): string[] {
  return [s.label, s.qid, s.day_in_year, s.day_in_year_qid].map((x) => norm(x)).filter(Boolean);
}

/**
 * Why a film fits a themed day, or null when it doesn't. Checks the strongest
 * ties first: the calendar listing it, then Wikidata subjects (setting, main
 * subject, what it shows), then the day's keywords in its genres, titles and plot.
 */
export function matchDay(
  day: ThemedDay,
  title: ThemedTitle,
  subjects?: SubjectFact[] | null
): ThemedMatch | null {
  const titlesExact = (day.titles || []).map((x) => norm(x));
  const filmTitles = [norm(title.title), norm(title.title_pl), norm(title.original_title)].filter(
    Boolean
  );
  if (titlesExact.length > 0 && filmTitles.some((t) => titlesExact.includes(t))) {
    return { by: 'listed' };
  }
  if (title.id && (day.imdb_ids || []).includes(title.id)) {
    return { by: 'listed' };
  }

  const sorted = [...(subjects || [])].sort(bySubjectStrength);
  const daySubjects = (day.subjects || []).map((x) => norm(x)).filter(Boolean);
  const keywords = (day.keywords || []).map((k) => norm(k)).filter(Boolean);
  const hits = (text: string) => keywords.some((k) => keywordHit(text, k));

  for (const s of sorted) {
    const words = subjectWords(s);
    // Keywords are looked for in the subject's name only: its day in the year can
    // name another holiday ("Easter − 47 days" for Mardi Gras).
    if (daySubjects.some((d) => words.includes(d)) || hits(norm(s.label))) {
      return { by: subjectMatchBy(s.rel), on: s.label ?? null };
    }
  }

  if (keywords.length === 0) return null;
  const genre = (title.genres || []).find((g) => hits(norm(g)));
  if (genre) return { by: 'genre', on: genre };
  if (filmTitles.some((t) => hits(t))) return { by: 'title' };
  if (hits(norm(title.plot))) return { by: 'plot' };
  return null;
}

export function matchesDay(
  day: ThemedDay,
  title: ThemedTitle,
  subjects?: SubjectFact[] | null
): boolean {
  return matchDay(day, title, subjects) !== null;
}

export function themedDatesFor(
  title: ThemedTitle,
  subjects?: SubjectFact[] | null,
  calendar?: ThemedDay[] | null
): DateEntry[] {
  const cal = calendar ?? loadDefaultCalendar();
  const out: DateEntry[] = [];
  for (const day of cal) {
    const match = matchDay(day, title, subjects);
    if (!match) continue;
    const item: DateEntry = {
      date: day.date ?? null,
      year: day.year ?? null,
      kind: day.kind || 'thematic',
      description: day.name || day.name_pl || day.id,
      person: null,
      confidence: day.confidence || 'medium',
      source: 'calendar',
      regions: day.regions?.length ? [...day.regions] : ['*'],
      match,
    };
    if (day.holiday_name) {
      item.holiday_name = day.holiday_name;
    }
    out.push(item);
  }
  return out;
}

/** The calendar day a baked calendar date came from, by holiday rule or by date. */
function calendarDayFor(item: DateEntry): ThemedDay | undefined {
  const cal = loadDefaultCalendar();
  if (item.holiday_name) {
    const byHoliday = cal.find((d) => d.holiday_name === item.holiday_name);
    if (byHoliday) return byHoliday;
  }
  if (!item.date) return undefined;
  return cal.find(
    (d) => d.date === item.date && (d.kind || 'thematic') === (item.kind || 'thematic')
  );
}

/**
 * Region tags for a baked calendar date, or `null` when the date is not from
 * the calendar. Hand-written lines carry their own.
 */
export function calendarRegionsFor(item: DateEntry): string[] | null {
  if (item.source !== 'calendar') return null;
  if (item.regions && item.regions.length > 0) return item.regions;
  const day = calendarDayFor(item);
  return day?.regions?.length ? day.regions : ['*'];
}

/**
 * Lists built before the calendar kept names apart from editing notes hold the
 * old text ("Valentine's Day — a film clearly tied to…"). Their calendar dates
 * show the day's current name instead; a rebuild adds why the film fits.
 */
export function withCurrentCalendarNames<T extends { dates: DateEntry[] }>(titles: T[]): T[] {
  return titles.map((t) => {
    if (!t.dates.some((d) => d.source === 'calendar' && !d.match)) return t;
    const dates = t.dates.map((d) => {
      if (d.source !== 'calendar' || d.match) return d;
      const day = calendarDayFor(d);
      return day?.name && day.name !== d.description ? { ...d, description: day.name } : d;
    });
    return { ...t, dates };
  });
}
