import { normalizeListTitle } from './storage';
import type { DateEntry, DatesDataset, TitleRecord } from './types';

export interface TitleDateEdits {
  hidden: string[];
  /** Dates typed in by hand, from when the film panel had an "Add a date" form: still shown. */
  added: DateEntry[];
}

/** Per-title overlay, keyed by IMDb id. Survives rebuild. */
export type ListDateEdits = Record<string, TitleDateEdits>;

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
  const rest = { ...item };
  delete rest.hidden;
  return rest;
}

/**
 * dates.json backup of the list as currently shown: user dates in, hidden dates
 * out, and the display name kept for a later restore.
 */
export function datasetForExport(
  dataset: DatesDataset,
  edits: ListDateEdits,
  displayName?: string
): DatesDataset {
  const titles = applyDateEdits(dataset.titles, edits).map((t) => ({
    ...t,
    dates: visibleDates(t.dates).map(stripRuntimeFields),
  }));
  if (displayName === undefined) return { ...dataset, titles };
  const title = normalizeListTitle(displayName);
  const meta = { ...dataset.meta };
  if (title) meta.title = title;
  else delete meta.title;
  return { ...dataset, meta, titles };
}
