import { fmtDmy, parseIsoDateString } from './pick';
import type { DateEntry, DateKind, DatesDataset, PersonRole, TitleRecord } from './types';

export interface TitleDateEdits {
  hidden: string[];
  added: DateEntry[];
}

/** Per-title overlay, keyed by IMDb id. Survives rebuild. */
export type ListDateEdits = Record<string, TitleDateEdits>;

export const USER_DATE_KINDS: Array<{ id: DateKind; label: string }> = [
  { id: 'story', label: 'Story' },
  { id: 'holiday', label: 'Holiday' },
  { id: 'event', label: 'Event' },
  { id: 'thematic', label: 'Thematic' },
  { id: 'premiere', label: 'World premiere' },
  { id: 'release_pl', label: 'Polish premiere' },
  { id: 'release_us', label: 'US premiere' },
  { id: 'release_gb', label: 'UK premiere' },
  { id: 'birth', label: 'Birth' },
  { id: 'death', label: 'Death' },
];

const PERSON_KINDS = new Set<DateKind>(['birth', 'death']);

export function dateNeedsPerson(kind: string): boolean {
  return PERSON_KINDS.has(kind as DateKind);
}

export function newUserDateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Stable id for hide/show. User dates keep their own id; engine dates match by fields. */
export function dateFingerprint(item: DateEntry): string {
  if (item.source === 'user' && item.id) return `user:${item.id}`;
  return [
    item.kind,
    item.date ?? '',
    item.year ?? '',
    item.person ?? '',
    item.holiday_name ?? '',
  ].join('|');
}

export function visibleDates(dates: DateEntry[] | undefined): DateEntry[] {
  return (dates || []).filter((d) => !d.hidden);
}

function emptyTitleEdits(): TitleDateEdits {
  return { hidden: [], added: [] };
}

function pruneTitleEdits(edits: TitleDateEdits): TitleDateEdits | null {
  const hidden = [...new Set(edits.hidden.filter(Boolean))];
  const added = (edits.added || []).filter((d) => d && d.kind);
  if (hidden.length === 0 && added.length === 0) return null;
  return { hidden, added };
}

function updateTitle(
  all: ListDateEdits,
  titleId: string,
  fn: (current: TitleDateEdits) => TitleDateEdits
): ListDateEdits {
  const next = pruneTitleEdits(fn(all[titleId] || emptyTitleEdits()));
  const out: ListDateEdits = { ...all };
  if (!next) delete out[titleId];
  else out[titleId] = next;
  return out;
}

export function hideDate(edits: ListDateEdits, titleId: string, item: DateEntry): ListDateEdits {
  const fp = dateFingerprint(item);
  return updateTitle(edits, titleId, (cur) => ({
    ...cur,
    hidden: cur.hidden.includes(fp) ? cur.hidden : [...cur.hidden, fp],
  }));
}

export function showDate(edits: ListDateEdits, titleId: string, item: DateEntry): ListDateEdits {
  const fp = dateFingerprint(item);
  return updateTitle(edits, titleId, (cur) => ({
    ...cur,
    hidden: cur.hidden.filter((h) => h !== fp),
  }));
}

export function addUserDate(edits: ListDateEdits, titleId: string, item: DateEntry): ListDateEdits {
  const fp = dateFingerprint(item);
  return updateTitle(edits, titleId, (cur) => ({
    hidden: cur.hidden.filter((h) => h !== fp),
    added: [...cur.added, item],
  }));
}

export function applyDateEdits(titles: TitleRecord[], edits: ListDateEdits): TitleRecord[] {
  if (!edits || Object.keys(edits).length === 0) return titles;
  return titles.map((t) => {
    const extra = edits[t.id];
    if (!extra) return t;
    const hidden = new Set(extra.hidden || []);
    const dates = [...(t.dates || []), ...(extra.added || [])].map((d) => {
      const marked = hidden.has(dateFingerprint(d));
      if (marked) return { ...d, hidden: true };
      if (d.hidden) {
        const rest = { ...d };
        delete rest.hidden;
        return rest;
      }
      return { ...d };
    });
    return { ...t, dates };
  });
}

function stripRuntimeFields(item: DateEntry): DateEntry {
  const { hidden: _hidden, ...rest } = item;
  return rest;
}

/** dates.json backup of the list as currently shown: user dates in, hidden dates out. */
export function datasetForExport(dataset: DatesDataset, edits: ListDateEdits): DatesDataset {
  const titles = applyDateEdits(dataset.titles, edits).map((t) => ({
    ...t,
    dates: visibleDates(t.dates).map(stripRuntimeFields),
  }));
  return { ...dataset, titles };
}

export interface UserDateDraft {
  iso: string;
  kind: DateKind;
  description?: string;
  person?: string;
  role?: PersonRole | string | null;
  includeYear?: boolean;
}

function countryForKind(kind: DateKind): string | null {
  if (kind === 'release_pl') return 'PL';
  if (kind === 'release_us') return 'US';
  if (kind === 'release_gb') return 'GB';
  return null;
}

function defaultDescription(
  kind: DateKind,
  day: number,
  month: number,
  year: number | null,
  person?: string
): string {
  const when = fmtDmy(day, month, year);
  if (kind === 'premiere') return `World premiere ${when}`;
  if (kind === 'release_pl') return `Polish premiere ${when}`;
  if (kind === 'release_us') return `US premiere ${when}`;
  if (kind === 'release_gb') return `UK premiere ${when}`;
  if (kind === 'birth' && person) return `${person} was born ${when}`;
  if (kind === 'death' && person) return `${person} died ${when}`;
  return `Tied to ${when}.`;
}

/** The year of a YYYY-MM-DD string, or null when it isn't a valid date. */
function isoYear(iso: string): number | null {
  try {
    return parseIsoDateString(iso).year;
  } catch {
    return null;
  }
}

/**
 * Whether a new date should count its year (for anniversaries) before the user
 * decides. The form starts on the day on screen, so that year is almost never
 * the real one: counting it would turn a quick add into "1st anniversary" next
 * year. A year the user picked themselves is meant to count.
 */
export function defaultIncludeYear(iso: string, onScreenIso: string): boolean {
  const year = isoYear(iso);
  return year !== null && year !== isoYear(onScreenIso);
}

export function buildUserDate(draft: UserDateDraft): DateEntry | null {
  let cal;
  try {
    cal = parseIsoDateString(draft.iso);
  } catch {
    return null;
  }
  if (dateNeedsPerson(draft.kind) && !draft.person?.trim()) return null;

  const includeYear = draft.includeYear !== false;
  const year = includeYear ? cal.year : null;
  const mmdd = `${String(cal.month).padStart(2, '0')}-${String(cal.day).padStart(2, '0')}`;
  const person = draft.person?.trim() || null;
  const note = draft.description?.trim() || '';
  const item: DateEntry = {
    id: newUserDateId(),
    date: mmdd,
    year,
    kind: draft.kind,
    description: note || defaultDescription(draft.kind, cal.day, cal.month, year, person || undefined),
    person,
    confidence: 'high',
    source: 'user',
  };
  if (dateNeedsPerson(draft.kind) && draft.role) item.role = draft.role;
  const country = countryForKind(draft.kind);
  if (country) item.country = country;
  return item;
}
