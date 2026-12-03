import { normalizeListTitle } from './storage';
import { withoutSeries } from './titleTypes';
import type { DatesDataset, ImportedTitle } from './types';

const TT_RE = /(tt\d{7,})/;
const TT_FULL_RE = /^tt\d{7,}$/;
const YEAR_RE = /(19\d{2}|20\d{2})/;

type ImportFormat =
  | 'dates_json'
  | 'titles_json'
  | 'imdb_csv'
  | 'letterboxd_csv'
  | 'text_ids';

export interface ParsedImport {
  kind: ImportFormat;
  titles: ImportedTitle[];
  prebuiltDataset?: DatesDataset;
  /** TV series, miniseries and episodes left out because the import named their type. */
  skippedSeries: number;
  /**
   * Lines (pasted text) or rows (CSV) that held no film, as people would recognise
   * them: the line itself, or the row's title. Shown after the build so nothing
   * goes missing silently.
   */
  dropped: string[];
}

/**
 * RFC-4180 compliant CSV parser that handles quoted fields, commas, and newlines inside quotes.
 */
function parseCsvRows(text: string): Record<string, string>[] {
  const cleaned = text.replace(/^\ufeff/, '');
  const rows: string[][] = [];
  let curRow: string[] = [];
  let curField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          curField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        curField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        curRow.push(curField);
        curField = '';
      } else if (ch === '\r') {
        if (cleaned[i + 1] === '\n') i++;
        curRow.push(curField);
        rows.push(curRow);
        curRow = [];
        curField = '';
      } else if (ch === '\n') {
        curRow.push(curField);
        rows.push(curRow);
        curRow = [];
        curField = '';
      } else {
        curField += ch;
      }
    }
  }
  if (curField.length > 0 || curRow.length > 0) {
    curRow.push(curField);
    rows.push(curRow);
  }
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim().replace(/^\ufeff/, ''));
  const result: Record<string, string>[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.length === 1 && row[0].trim() === '') continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = (row[c] ?? '').trim();
    }
    result.push(obj);
  }
  return result;
}

function sniffFormat(raw: string): ImportFormat {
  const trimmed = raw.replace(/^\ufeff/, '').trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        Array.isArray(parsed.titles)
      ) {
        const first = parsed.titles[0];
        if (first && Array.isArray(first.dates)) {
          return 'dates_json';
        }
        return 'titles_json';
      }
      if (Array.isArray(parsed)) {
        if (parsed[0] && Array.isArray(parsed[0].dates)) {
          return 'dates_json';
        }
        return 'titles_json';
      }
    } catch {
      // fall through to CSV / text detection
    }
  }

  const head = trimmed.split(/\r?\n/).slice(0, 5);
  const first = head[0] || '';
  const low = first.toLowerCase();

  if (low.includes('const') && (low.includes('title') || low.includes('url') || low.includes('title type'))) {
    return 'imdb_csv';
  }
  if (
    low.includes('letterboxd uri') ||
    low.startsWith('date,name,year') ||
    low.startsWith('name,year') ||
    (low.includes('name') && low.includes('year'))
  ) {
    return 'letterboxd_csv';
  }
  const body = head.join('\n');
  if (
    TT_RE.test(body) &&
    (!first.includes(',') || first.trim().startsWith('tt') || low.includes('imdb.com/title'))
  ) {
    return 'text_ids';
  }
  const first30 = trimmed.split(/\r?\n/).slice(0, 30);
  if (first30.every((ln) => !ln.trim() || ln.trim().startsWith('#') || TT_RE.test(ln))) {
    return 'text_ids';
  }
  if (low.includes('const')) {
    return 'imdb_csv';
  }
  return 'text_ids';
}

function parseYear(s?: string | null): number | null {
  if (!s) return null;
  const m = YEAR_RE.exec(s);
  return m ? Number(m[1]) : null;
}

function typeFromImdb(s?: string | null): string {
  const norm = (s || '').trim().toLowerCase();
  const mapping: Record<string, string> = {
    movie: 'movie',
    'tv series': 'tvSeries',
    'tv mini series': 'tvMiniSeries',
    'tv miniseries': 'tvMiniSeries',
    'tv episode': 'tvEpisode',
    'tv special': 'tvSpecial',
    'tv movie': 'movie',
    video: 'movie',
    short: 'movie',
  };
  return mapping[norm] || norm.replace(/\s+/g, '') || 'movie';
}

const MONTH_MAP: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

function parseRelease(
  s?: string | null
): { year: number | null; month: number | null; day: number | null } | null {
  if (!s) return null;
  const str = s.trim();
  const dmy = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(str);
  if (dmy) {
    const mon =
      MONTH_MAP[dmy[2].toLowerCase()] || MONTH_MAP[dmy[2].slice(0, 3).toLowerCase()];
    if (mon) {
      return { year: Number(dmy[3]), month: mon, day: Number(dmy[1]) };
    }
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (iso) {
    return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  }
  const y = parseYear(str);
  return y ? { year: y, month: null, day: null } : null;
}

/** How a CSV row that held no film shows in the summary: its title, or its row number. */
function rowLabel(row: Record<string, string>, index: number, ...titleKeys: string[]): string {
  for (const key of titleKeys) {
    const v = (row[key] || '').trim();
    if (v) return v;
  }
  // +2: the header is row 1, and people count from 1.
  return `Row ${index + 2}`;
}

function parseImdbCsv(text: string): { titles: ImportedTitle[]; dropped: string[] } {
  const rows = parseCsvRows(text);
  const titles: ImportedTitle[] = [];
  const dropped: string[] = [];
  let pos = 0;
  for (const [index, row] of rows.entries()) {
    let tid = row['Const'] || row['const'] || '';
    if (!TT_FULL_RE.test(tid)) {
      const m = TT_RE.exec(row['URL'] || row['Url'] || '');
      tid = m ? m[1] : '';
    }
    if (!TT_FULL_RE.test(tid)) {
      dropped.push(rowLabel(row, index, 'Title', 'Original Title'));
      continue;
    }
    pos++;
    const dirRaw = row['Directors'] || row['Director'] || '';
    const directors = dirRaw
      .split(/,\s*/)
      .filter(Boolean)
      .map((name) => ({ nconst: null, name }));
    const genres = (row['Genres'] || '').split(/,\s*/).filter(Boolean);
    const rel = parseRelease(row['Release Date']);
    let year = parseYear(row['Year']);
    if (year === null && rel) {
      year = rel.year;
    }
    let rating: number | null = null;
    const rawR = row['IMDb Rating'] || '';
    if (rawR) {
      const parsedR = Number(rawR.replace(',', '.'));
      if (!Number.isNaN(parsedR)) {
        rating = parsedR;
      }
    }
    titles.push({
      position: pos,
      id: tid,
      title: row['Title'] || tid,
      original_title: row['Original Title'] || row['Title'] || tid,
      type: typeFromImdb(row['Title Type']),
      type_text: row['Title Type'] || null,
      year,
      end_year: null,
      imdb_rating: rating,
      votes: null,
      imdb_release: rel,
      genres,
      plot: null,
      directors,
      cast: [],
      writers: [],
      composers: [],
      runtime_seconds: null,
      source: 'imdb_csv',
    });
  }
  return { titles, dropped };
}

function parseLetterboxdCsv(text: string): { titles: ImportedTitle[]; dropped: string[] } {
  const rows = parseCsvRows(text);
  const titles: ImportedTitle[] = [];
  const dropped: string[] = [];
  let pos = 0;
  for (const [index, row] of rows.entries()) {
    const name = row['Name'] || row['Title'] || row['name'] || '';
    const year = parseYear(row['Year'] || row['year'] || '');
    if (!name) {
      dropped.push(rowLabel(row, index));
      continue;
    }
    pos++;
    let tid: string | null = null;
    const m = TT_RE.exec(row['IMDb ID'] || row['imdbID'] || row['URL'] || '');
    if (m) tid = m[1];
    titles.push({
      position: pos,
      id: tid,
      title: name,
      original_title: name,
      type: 'movie',
      type_text: null,
      year,
      end_year: null,
      imdb_rating: null,
      votes: null,
      imdb_release: null,
      genres: [],
      plot: null,
      directors: [],
      cast: [],
      writers: [],
      composers: [],
      runtime_seconds: null,
      letterboxd_uri: row['Letterboxd URI'] || null,
      source: 'letterboxd_csv',
    });
  }
  return { titles, dropped };
}

function parseTextIds(text: string): { titles: ImportedTitle[]; dropped: string[] } {
  const titles: ImportedTitle[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  let pos = 0;
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const matches = s.match(/tt\d{7,}/g);
    if (!matches) {
      dropped.push(s);
      continue;
    }
    for (const tid of matches) {
      if (seen.has(tid)) continue;
      seen.add(tid);
      pos++;
      titles.push({
        position: pos,
        id: tid,
        title: tid,
        original_title: tid,
        type: 'movie',
        type_text: null,
        year: null,
        end_year: null,
        imdb_rating: null,
        votes: null,
        imdb_release: null,
        genres: [],
        plot: null,
        directors: [],
        cast: [],
        writers: [],
        composers: [],
        runtime_seconds: null,
        source: 'text_ids',
      });
    }
  }
  return { titles, dropped };
}

/** A dates.json backup already holds its dates, so it can be restored without a build. */
export function isDatesBackup(raw: string): boolean {
  return sniffFormat(raw) === 'dates_json';
}

/** `dates.json` and `titles.json` name the file, not the list. */
const GENERIC_FILE_STEMS = new Set(['dates', 'titles']);

function fileStem(fileName: string): string {
  return fileName
    .replace(/\.(csv|txt|json)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
}

function slugKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
}

/** Title and key stored on a dates.json backup, when this text is one. */
function backupNaming(raw: string): { title: string | null; list: string | null } | null {
  if (!isDatesBackup(raw)) return null;
  try {
    const parsed = JSON.parse(raw.replace(/^\ufeff/, '').trim()) as {
      meta?: { title?: unknown; list?: unknown };
    };
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { title: null, list: null };
    }
    const meta = parsed.meta;
    if (!meta || typeof meta !== 'object') return { title: null, list: null };
    const title = typeof meta.title === 'string' ? normalizeListTitle(meta.title) : '';
    const list = typeof meta.list === 'string' ? meta.list.trim() : '';
    return { title: title || null, list: list || null };
  } catch {
    return null;
  }
}

/**
 * Name a chosen file offers for the list, or null when the file should leave
 * Name alone. A backup's stored display name wins, so "Filmy na zimę" survives
 * a download called `two-films-dates.json`. An older backup has no title: the
 * `-dates` on `${key}-dates.json` is only the download suffix, and a key that
 * itself ends in `-dates` stays whole.
 */
export function suggestedImportName(fileName: string, raw: string): string | null {
  const backup = backupNaming(raw);
  if (backup?.title) return backup.title;
  const stem = fileStem(fileName);
  if (backup?.list && stem === `${slugKey(backup.list)}-dates`) return backup.list;
  if (!stem || GENERIC_FILE_STEMS.has(stem)) return null;
  return stem;
}

/** Parses an import and leaves out the TV series it can recognise by type. */
export function parseContent(raw: string, listName = 'custom'): ParsedImport {
  const parsed = parseAnyFormat(raw, listName);
  const { films, skipped } = withoutSeries(parsed.titles);
  const result: ParsedImport = { ...parsed, titles: films, skippedSeries: skipped };
  if (parsed.prebuiltDataset) {
    const kept = withoutSeries(parsed.prebuiltDataset.titles).films;
    result.prebuiltDataset = {
      ...parsed.prebuiltDataset,
      meta: { ...parsed.prebuiltDataset.meta, title_count: kept.length },
      titles: kept,
    };
  }
  return result;
}

function parseAnyFormat(raw: string, listName: string): Omit<ParsedImport, 'skippedSeries'> {
  const kind = sniffFormat(raw);
  if (kind === 'dates_json') {
    const parsed = JSON.parse(raw.replace(/^\ufeff/, '').trim());
    const dataset: DatesDataset = Array.isArray(parsed)
      ? {
          meta: {
            list: listName,
            title_count: parsed.length,
            built_at: new Date().toISOString().slice(0, 10),
          },
          titles: parsed,
        }
      : parsed;
    const titles: ImportedTitle[] = dataset.titles.map((t, i) => ({
      position: i + 1,
      id: t.id,
      title: t.title,
      original_title: t.original_title || t.title,
      type: t.type || 'movie',
      year: t.year ?? null,
      imdb_rating: t.imdb_rating ?? null,
      genres: t.genres || [],
      directors: (t.directors || []).map((name) => ({ name })),
      writers: (t.writers || []).map((name) => ({ name })),
      composers: (t.composers || []).map((name) => ({ name })),
      cast: (t.cast || []).map((name) => ({ name })),
      source: 'dates_json',
    }));
    return { kind, titles, prebuiltDataset: dataset, dropped: [] };
  }
  if (kind === 'titles_json') {
    const parsed = JSON.parse(raw.replace(/^\ufeff/, '').trim());
    const arr = Array.isArray(parsed) ? parsed : parsed.titles || [];
    const titles: ImportedTitle[] = arr.map((t: Record<string, unknown>, idx: number) => ({
      position: idx + 1,
      id: typeof t.id === 'string' ? t.id : null,
      title: String(t.title || t.name || t.id || ''),
      original_title: String(t.original_title || t.title || t.name || ''),
      type: typeof t.type === 'string' ? t.type : 'movie',
      year: typeof t.year === 'number' ? t.year : parseYear(String(t.year || '')),
      imdb_rating: typeof t.imdb_rating === 'number' ? t.imdb_rating : null,
      genres: Array.isArray(t.genres) ? (t.genres as string[]) : [],
      directors: Array.isArray(t.directors)
        ? t.directors.map((d: unknown) =>
            typeof d === 'string' ? { name: d } : (d as { name?: string; nconst?: string })
          )
        : [],
      cast: Array.isArray(t.cast)
        ? t.cast.map((c: unknown) =>
            typeof c === 'string' ? { name: c } : (c as { name?: string; nconst?: string })
          )
        : [],
      source: 'titles_json',
    }));
    return { kind, titles, dropped: [] };
  }
  if (kind === 'imdb_csv') {
    return { kind, ...parseImdbCsv(raw) };
  }
  if (kind === 'letterboxd_csv') {
    return { kind, ...parseLetterboxdCsv(raw) };
  }
  return { kind: 'text_ids', ...parseTextIds(raw) };
}
