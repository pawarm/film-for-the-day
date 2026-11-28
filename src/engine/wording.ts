/**
 * How a reason reads on screen: the plain sentences on the card, the longer
 * reason text, which facts to show, and film type labels.
 */
import {
  addDays,
  anniversaryAge,
  fmtDmy,
  MONTHS,
  ordinal,
  parseMmdd,
  type CalDate,
} from './calendar';
import { isReleaseKind } from './region';
import { dayKey, strongestBy } from './scoring';
import type { DateEntry, ScoredReason } from './types';

export function reasonText(item: DateEntry, on: CalDate, delta: number): string {
  const [month, day] = parseMmdd(item.date);
  const year = item.year;
  const kind = item.kind;
  const person = item.person;
  const desc = item.description || '';

  const when = month && day ? fmtDmy(day, month, year) : null;
  const occ = addDays(on, delta);
  const age = month && day ? anniversaryAge(year, month, day, occ) : null;

  let near = '';
  if (delta !== 0) {
    if (delta === -1) near = ' (yesterday)';
    else if (delta === 1) near = ' (tomorrow)';
    else if (delta < 0) near = ` (${Math.abs(delta)} days ago)`;
    else near = ` (in ${delta} days)`;
  }

  if (kind === 'birth' && person && when) {
    if (age && age > 0) {
      return `${person}: ${ordinal(age)} birthday (${when})${near}`;
    }
    return `Birthday: ${person} (${when})${near}`;
  }
  if (kind === 'death' && person && when) {
    if (age && age > 0) {
      return `${person}: ${ordinal(age)} anniversary of their death (${when})${near}`;
    }
    return `Anniversary of the death of ${person} (${when})${near}`;
  }

  if (isReleaseKind(kind) && when) {
    if (desc) {
      const label = desc.replace(/\.+$/, '');
      if (age === 0) return `${label} — today${near}`;
      if (age && age > 0) return `${label} – ${ordinal(age)} anniversary${near}`;
      return label + near;
    }
    const labelMap: Record<string, string> = {
      premiere: 'World premiere',
      release_pl: 'Polish premiere',
      release_us: 'US premiere',
      release_gb: 'UK premiere',
      release_imdb: 'Premiere (IMDb date)',
    };
    const label = labelMap[kind] || 'Premiere';
    if (age === 0) return `${label} today, ${when}${near}`;
    if (age && age > 0) return `${label} ${when} – ${ordinal(age)} anniversary${near}`;
    return `${label} ${when}${near}`;
  }

  let extra = '';
  if (age && age > 0 && year !== null && year !== undefined) {
    extra = ` – ${ordinal(age)} anniversary`;
  }
  let text = desc ? desc : when || '';
  if (extra && !text.toLowerCase().includes('anniversary')) {
    text = text.replace(/\.+$/, '') + extra;
  }
  return text + near;
}

/** Past and present forms; the film title is the implied subject. */
const RELEASE_VERBS: Record<string, [string, string]> = {
  premiere: ['premiered', 'premieres'],
  release_pl: ['premiered in Poland', 'premieres in Poland'],
  release_us: ['premiered in the US', 'premieres in the US'],
  release_gb: ['premiered in the UK', 'premieres in the UK'],
  release_imdb: ['was released', 'is released'],
};

/**
 * Groups reasons that state the same fact: the premieres of one day (world, US,
 * Polish), or the story and holiday entries of one day. Each person's birth or
 * death is a fact of its own.
 */
function factKey(r: ScoredReason): string {
  if (RELEASE_VERBS[r.kind] !== undefined) return `${dayKey(r)}|release`;
  if (r.kind === 'birth' || r.kind === 'death') {
    return `${dayKey(r)}|${r.kind}|${r.person ?? ''}`;
  }
  return `${dayKey(r)}|occasion`;
}

/**
 * Reasons to show for a pick: each distinct fact once, the selected day first.
 */
export function displayReasons(reasons: ScoredReason[]): ScoredReason[] {
  return strongestBy(reasons, factKey).sort((a, b) => {
    const aNear = a.delta === 0 ? 0 : 1;
    const bNear = b.delta === 0 ? 0 : 1;
    return aNear - bNear || b.score - a.score;
  });
}

const ROLE_CLAUSE: Record<string, string> = {
  director: 'who directed it',
  writer: 'who wrote it',
  composer: 'who scored it',
  cast: 'who appears in it',
  voice: 'who voices a character in it',
};

const WIKIDATA_SUBJECT_RE = /^Wikidata subject \/ event:\s*(.+?)\s*\([^()]*\)\.?$/;

/**
 * Where a reason's day sits relative to the day on screen. On today it reads
 * "today", "tomorrow", "yesterday". On any other day those would be wrong, and
 * "the day after" leaves you asking "after what?", so a nearby day is named by
 * its date: "on 1 December". Movable dates with no fixed day fall back to
 * "the day before" / "the day after".
 */
function dayWord(delta: number, isToday: boolean, mmdd?: string | null): string {
  if (isToday) {
    if (delta === 0) return 'today';
    if (delta === -1) return 'yesterday';
    if (delta === 1) return 'tomorrow';
    if (delta === -2) return 'the day before yesterday';
    if (delta === 2) return 'the day after tomorrow';
    return delta < 0 ? `${-delta} days ago` : `in ${delta} days`;
  }
  if (delta === 0) return 'on this day';
  const [month, day] = parseMmdd(mmdd);
  if (month && day) return `on ${day} ${MONTHS[month]}`;
  if (delta === -1) return 'the day before';
  if (delta === 1) return 'the day after';
  const count = Math.abs(delta) === 2 ? 'two' : String(Math.abs(delta));
  return `${count} days ${delta < 0 ? 'before' : 'after'}`;
}

function agoPhrase(age: number, delta: number, isToday: boolean, mmdd?: string | null): string {
  const when = dayWord(delta, isToday, mmdd);
  if (age === 0) return when;
  return `${age === 1 ? 'a year' : `${age} years`} ago ${when}`;
}

function withPeriod(s: string): string {
  const t = s.trim();
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

/**
 * The reason as one plain sentence, e.g. "premiered 84 years ago yesterday."
 * Premiere sentences start lowercase because they continue from the film title.
 * Pass `isToday: false` when the day on screen is not today.
 */
export function reasonSentence(
  r: ScoredReason,
  { isToday = true }: { isToday?: boolean } = {}
): string {
  const age = r.age ?? null;
  const isPerson = r.kind === 'birth' || r.kind === 'death';

  if (isPerson && r.person && age !== null) {
    const clause = r.role ? ROLE_CLAUSE[r.role] : undefined;
    const who = clause ? `${r.person}, ${clause},` : r.person;
    const verb = r.kind === 'birth' ? 'was born' : 'died';
    return `${who} ${verb} ${agoPhrase(age, r.delta, isToday, r.date)}.`;
  }

  const verbs = RELEASE_VERBS[r.kind];
  if (verbs && age !== null) {
    if (age === 0) {
      return `${r.delta < 0 ? verbs[0] : verbs[1]} ${dayWord(r.delta, isToday, r.date)}.`;
    }
    return `${verbs[0]} ${agoPhrase(age, r.delta, isToday, r.date)}.`;
  }

  const desc = (r.description || '').trim();
  if (desc && !verbs && !isPerson) {
    const subject = WIKIDATA_SUBJECT_RE.exec(desc);
    const base = withPeriod(subject ? subject[1] : desc);
    let tail = '';
    if (age !== null && age > 0) tail = agoPhrase(age, r.delta, isToday, r.date);
    else if (r.delta !== 0) tail = dayWord(r.delta, isToday, r.date);
    return tail ? `${base} ${tail[0].toUpperCase()}${tail.slice(1)}.` : base;
  }

  return withPeriod(r.text);
}

export function typeLabel(t?: string | null): string {
  if (!t) return 'movie';
  const map: Record<string, string> = {
    movie: 'movie',
    tvSeries: 'series',
    tvMiniSeries: 'miniseries',
    tvSpecial: 'special',
  };
  return map[t] || t;
}
