import calendarData from '../../data/calendar/themed_days.json';
import type { DateEntry, SubjectFact, ThemedDay } from './types';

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

export function keywordHit(hay: string, kw: string): boolean {
  if (!kw) return false;
  // Unicode-aware word boundary equivalent to Python's (?<!\w)...(?!\w)
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(kw)}(?![\\p{L}\\p{N}_])`, 'iu');
  return pattern.test(hay);
}

function buildHaystack(
  title: {
    title?: string | null;
    title_pl?: string | null;
    original_title?: string | null;
    plot?: string | null;
    genres?: string[] | null;
  },
  subjects?: SubjectFact[] | null
): string {
  const parts: string[] = [
    title.title || '',
    title.title_pl || '',
    title.original_title || '',
    title.plot || '',
    (title.genres || []).join(' '),
  ];
  for (const s of subjects || []) {
    parts.push(s.label || '');
    parts.push(s.rel || '');
    if (s.day_in_year) parts.push(s.day_in_year);
  }
  return norm(parts.join(' | '));
}

function subjectLabels(subjects?: SubjectFact[] | null): Set<string> {
  const out = new Set<string>();
  for (const s of subjects || []) {
    const lab = norm(s.label);
    if (lab) out.add(lab);
    const qid = (s.qid || '').toLowerCase();
    if (qid) out.add(qid);
    const diy = norm(s.day_in_year);
    if (diy) out.add(diy);
    const diyQid = (s.day_in_year_qid || '').toLowerCase();
    if (diyQid) out.add(diyQid);
  }
  return out;
}

export function matchesDay(
  day: ThemedDay,
  title: {
    id?: string | null;
    title?: string | null;
    title_pl?: string | null;
    original_title?: string | null;
    plot?: string | null;
    genres?: string[] | null;
  },
  subjects?: SubjectFact[] | null
): boolean {
  const titlesExact = (day.titles || []).map((x) => norm(x));
  const filmTitles = [
    norm(title.title),
    norm(title.title_pl),
    norm(title.original_title),
  ];
  if (titlesExact.length > 0 && filmTitles.some((t) => t && titlesExact.includes(t))) {
    return true;
  }

  const ids = new Set(day.imdb_ids || []);
  if (title.id && ids.has(title.id)) {
    return true;
  }

  const subj = subjectLabels(subjects);
  for (const s of day.subjects || []) {
    const ns = norm(s);
    if (ns && subj.has(ns)) {
      return true;
    }
  }

  const hay = buildHaystack(title, subjects);
  const keywords = (day.keywords || []).map((k) => norm(k)).filter(Boolean);
  if (keywords.length > 0 && keywords.some((k) => keywordHit(hay, k))) {
    return true;
  }

  return false;
}

export function themedDatesFor(
  title: {
    id?: string | null;
    title?: string | null;
    title_pl?: string | null;
    original_title?: string | null;
    plot?: string | null;
    genres?: string[] | null;
  },
  subjects?: SubjectFact[] | null,
  calendar?: ThemedDay[] | null
): DateEntry[] {
  const cal = calendar ?? loadDefaultCalendar();
  const out: DateEntry[] = [];
  for (const day of cal) {
    if (!matchesDay(day, title, subjects)) continue;
    const item: DateEntry = {
      date: day.date ?? null,
      year: day.year ?? null,
      kind: day.kind || 'thematic',
      description: day.description || day.name || day.name_pl || day.id,
      person: null,
      confidence: day.confidence || 'medium',
      source: 'calendar',
    };
    if (day.holiday_name) {
      item.holiday_name = day.holiday_name;
    }
    out.push(item);
  }
  return out;
}
