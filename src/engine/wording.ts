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
import type { DateEntry, ScoredReason, ThemedMatch } from './types';

export const WILDCARD_REASON = 'A wildcard for tonight';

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

  // A story year is when the film is set, not an anniversary of the film.
  // A historical event still gets "Nth anniversary" in the long reason text.
  let extra = '';
  if (kind === 'event' && age && age > 0 && year !== null && year !== undefined) {
    extra = ` – ${ordinal(age)} anniversary`;
  }
  let text = desc ? desc : when || '';
  if (extra && !text.toLowerCase().includes('anniversary')) {
    text = text.replace(/\.+$/, '') + extra;
  }
  return text + near;
}

/** Past and present forms for a premiere sentence. */
const RELEASE_VERBS: Record<string, [string, string]> = {
  premiere: ['premiered', 'premieres'],
  release_pl: ['premiered in Poland', 'premieres in Poland'],
  release_us: ['premiered in the US', 'premieres in the US'],
  release_gb: ['premiered in the UK', 'premieres in the UK'],
  release_imdb: ['was released', 'is released'],
};

/** A later US date: the film opening across the country rather than premiering. */
const WIDE_US_VERBS: [string, string] = ['opened across the US', 'opens across the US'];

function releaseVerbs(r: ScoredReason): [string, string] | undefined {
  if (r.kind === 'release_us' && r.release_stage === 'wide') return WIDE_US_VERBS;
  return RELEASE_VERBS[r.kind];
}

/** A person's name for comparison: case and spacing aside. */
function personKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Groups reasons that state the same fact: the premieres of one day (world, US,
 * Polish), or the story and holiday entries of one day. Each person's birth or
 * death is a fact of its own.
 */
function factKey(r: ScoredReason): string {
  if (RELEASE_VERBS[r.kind] !== undefined) return `${dayKey(r)}|release`;
  if (r.kind === 'birth' || r.kind === 'death') {
    return `${dayKey(r)}|${r.kind}|${r.person ? personKey(r.person) : ''}`;
  }
  return `${dayKey(r)}|occasion`;
}

/** A story about someone, and that person's own birth or death, are one fact. */
function coveredByTheirStory(reasons: ScoredReason[], r: ScoredReason): boolean {
  if ((r.kind !== 'birth' && r.kind !== 'death') || !r.person) return false;
  const who = personKey(r.person);
  const day = dayKey(r);
  return reasons.some(
    (other) =>
      other !== r &&
      other.person &&
      other.kind !== 'birth' &&
      other.kind !== 'death' &&
      dayKey(other) === day &&
      personKey(other.person) === who
  );
}

/**
 * Reasons to show for a pick: each distinct fact once, the selected day first.
 * A person's birth or death is left out when the day already tells their story.
 */
export function displayReasons(reasons: ScoredReason[]): ScoredReason[] {
  const distinct = strongestBy(reasons, factKey);
  return distinct
    .filter((r) => !coveredByTheirStory(distinct, r))
    .sort((a, b) => {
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
  author: 'whose work it is based on',
  cinematographer: 'who shot it',
  editor: 'who edited it',
  producer: 'who produced it',
};

/** How this person is tied to the film; names the character when we have it. */
function roleClause(r: ScoredReason): string | undefined {
  if (!r.role) return undefined;
  const character = r.character?.trim();
  if (character) {
    if (r.role === 'cast') return `who plays ${character}`;
    if (r.role === 'voice') return `who voices ${character}`;
  }
  return ROLE_CLAUSE[r.role];
}

const NEAR_SUFFIX_RE = / \((?:yesterday|tomorrow|\d+ days ago|in \d+ days)\)$/;

/** "Wikidata subject / event: Gunpowder Plot (5 November 1605)." → label, date. */
const WIKIDATA_SUBJECT_RE = /^Wikidata subject \/ event:\s*(.+?)\s*\(([^()]*)\)\.?$/;

const MONTH_NAMES = Object.values(MONTHS).join('|');
/** A Wikidata item that is only a date: "October 24, 1988". */
const DATE_LABEL_RE = new RegExp(
  `^(?:(?:${MONTH_NAMES}) \\d{1,2},? \\d{4}|\\d{1,2} (?:${MONTH_NAMES}),? \\d{4})$`
);

/**
 * The day word for a fact on the day on screen: "today", or "on this day" when
 * the day on screen is not today. A fact from a nearby day carries no day word
 * in its sentence; the card tags it with `nearDayTag` instead.
 */
function dayWord(isToday: boolean): string {
  return isToday ? 'today' : 'on this day';
}

function agoPhrase(age: number, delta: number, isToday: boolean): string {
  const when = delta === 0 ? dayWord(isToday) : '';
  if (age === 0) return when;
  return `${age === 1 ? 'a year' : `${age} years`} ago${when ? ` ${when}` : ''}`;
}

/**
 * A short label for a fact from a nearby day, shown before its sentence: on
 * today "Yesterday" or "Tomorrow"; on another day its date, "28 Nov", since
 * "the day before" would leave you asking "before what?". Null for a fact on
 * the day on screen.
 */
export function nearDayTag(
  r: ScoredReason,
  { isToday = true }: { isToday?: boolean } = {}
): string | null {
  const delta = r.delta;
  if (delta === 0) return null;
  if (isToday) {
    if (delta === -1) return 'Yesterday';
    if (delta === 1) return 'Tomorrow';
    return delta < 0 ? `${-delta} days ago` : `In ${delta} days`;
  }
  const [month, day] = parseMmdd(r.date);
  if (month && day) return `${day} ${MONTHS[month].slice(0, 3)}`;
  return delta < 0 ? 'The day before' : 'The day after';
}

/** "a" or "an" before a word, by its first letter. */
function article(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}

/**
 * A genre inside a sentence: "a Christmas film", "a horror film". It keeps its
 * capital only when the day's name has the same word ("Christmas").
 */
function genrePhrase(genre: string, dayName: string): string {
  const g = genre.trim().replace(/\s+(film|movie)s?$/i, '');
  const proper = new RegExp(`\\b${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(dayName);
  const word = proper ? g : g.toLowerCase();
  return `${article(word)} ${word} film`;
}

/** Wikidata names events without "the": "French Revolution", "Storming of the Bastille". */
const EVENT_NOUN_RE =
  /^(?:[A-Z][\w'’-]*\s+)*(?:Revolution|Revolutionary War|War|Battle|Siege|Storming|Declaration|Uprising|Rising|Invasion|Landings?|Armistice|Restoration)\b/;

/** A subject inside a sentence: "the French Revolution", but "Midsummer" and "maypole" as they are. */
function subjectPhrase(label: string): string {
  return EVENT_NOUN_RE.test(label) ? `the ${label}` : label;
}

/** Wikidata event labels that read as common nouns: "death of Adolf Hitler", "1966 flood of the Arno". */
const EVENT_START_RE = /^(?:[a-z0-9]|(?:Assassination|Attack|Bombing|Death|Fall|Sinking)\b)/;
/** …and event labels that end in one: "Gunpowder Plot", "September 11 attacks". */
const EVENT_END_RE =
  /\b(?:affair|agreement|attacks?|bombings?|coup|coup d['’]état|crisis|disaster|evacuation|flood|heist|incident|massacre|plot|raid|riots?|scandal|treaty)$/i;

/**
 * A dated Wikidata event inside a sentence: "the Gunpowder Plot", "the death
 * of Adolf Hitler", but "Kristallnacht" and "Woodstock" as they are.
 */
function eventPhrase(label: string): string {
  if (/^the\s/i.test(label)) return label;
  const common = EVENT_START_RE.test(label) || EVENT_END_RE.test(label);
  return common ? `the ${label}` : subjectPhrase(label);
}

/**
 * A dated Wikidata subject of the film as a sentence. Its label alone is a
 * noun ("Mishima incident") or just a date ("October 24, 1988").
 */
function subjectSentence(r: ScoredReason, label: string, when: string, isToday: boolean): string {
  if (DATE_LABEL_RE.test(label)) return `Part of the story takes place on ${when}.`;
  const event = eventPhrase(label);
  // A story year is when the film is set, not an anniversary.
  if (r.kind === 'story') return `Part of the story is set during ${event}.`;
  const age = r.age ?? null;
  const ago = age !== null && age > 0 ? agoPhrase(age, r.delta, isToday) : '';
  return ago ? `The film shows ${event}, which happened ${ago}.` : `The film shows ${event}.`;
}

/**
 * Why a themed day fits the film, in one sentence about the day on screen:
 * "It's Christmas, and it's a Christmas film."
 */
export function occasionSentence(dayName: string, match: ThemedMatch): string {
  const name = dayName.trim().replace(/[.!?]+$/, '');
  const label = (match.on || '').trim();
  const sameAsDay = label.toLowerCase() === name.toLowerCase();
  switch (match.by) {
    case 'setting':
      return `It's ${name}, when the story is set.`;
    case 'about':
      return label && !sameAsDay
        ? `It's ${name}, and the film is about ${subjectPhrase(label)}.`
        : `It's ${name}, which the film is about.`;
    case 'features':
      return label && !sameAsDay
        ? `It's ${name}, and the film features ${subjectPhrase(label)}.`
        : `It's ${name}, and the film features it.`;
    case 'genre':
      return label ? `It's ${name}, and it's ${genrePhrase(label, name)}.` : `It's ${name}.`;
    case 'title':
      return `It's ${name}, and it's right there in the title.`;
    case 'plot':
      return `It's ${name}, and it comes up in the story.`;
    case 'listed':
    default:
      return `It's ${name}, and this film is made for it.`;
  }
}

function withPeriod(s: string): string {
  const t = s.trim();
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

function sentenceCase(s: string): string {
  const t = s.trim();
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * The reason as one plain sentence, e.g. "Premiered 84 years ago today."
 * Pass `isToday: false` when the day on screen is not today. A fact from a
 * nearby day leaves its day out ("Premiered 84 years ago."): show `nearDayTag`
 * with it.
 */
export function reasonSentence(
  r: ScoredReason,
  { isToday = true }: { isToday?: boolean } = {}
): string {
  const age = r.age ?? null;
  const isPerson = r.kind === 'birth' || r.kind === 'death';

  if (isPerson && r.person && age !== null) {
    const clause = roleClause(r);
    const who = clause ? `${r.person}, ${clause},` : r.person;
    const verb = r.kind === 'birth' ? 'was born' : 'died';
    const ago = agoPhrase(age, r.delta, isToday);
    return ago ? `${who} ${verb} ${ago}.` : `${who} ${verb}.`;
  }

  const verbs = releaseVerbs(r);
  if (verbs && age !== null) {
    if (age === 0) {
      const verb = r.delta < 0 ? verbs[0] : verbs[1];
      const body = r.delta === 0 ? `${verb} ${dayWord(isToday)}.` : `${verb}.`;
      return sentenceCase(body);
    }
    return sentenceCase(`${verbs[0]} ${agoPhrase(age, r.delta, isToday)}.`);
  }

  const desc = (r.description || '').trim();
  // A themed day on the day on screen says why it fits; from a nearby day, its name is enough.
  if (desc && r.match && r.delta === 0) return occasionSentence(desc, r.match);
  if (desc && !verbs && !isPerson) {
    const subject = WIKIDATA_SUBJECT_RE.exec(desc);
    if (subject) return subjectSentence(r, subject[1], subject[2], isToday);
    const base = withPeriod(desc);
    // Story and holiday years are when the film is set, not an anniversary.
    if (r.kind === 'story' || r.kind === 'holiday' || r.kind === 'thematic') return base;
    // The line already gives the date, so the anniversary follows as its own sentence.
    const tail = age !== null && age > 0 ? agoPhrase(age, r.delta, isToday) : '';
    return tail ? `${base} That was ${tail}.` : base;
  }

  // The long reason text ends a nearby day with "(yesterday)"; the tag says that now.
  return withPeriod(r.delta === 0 ? r.text : r.text.replace(NEAR_SUFFIX_RE, ''));
}

const CLUE_ROLES = new Map([
  ['director', 'Its director'],
  ['writer', 'One of its writers'],
  ['composer', 'Its composer'],
  ['cast', 'One of its actors'],
  ['voice', 'One of its voice actors'],
  ['author', 'The author of its source material'],
  ['cinematographer', 'Its cinematographer'],
  ['editor', 'One of its editors'],
  ['producer', 'One of its producers'],
]);

/**
 * A clue about a reason in controlled wording and calendar values only. A sealed
 * ticket uses it in place of a reason whose own sentence would name the film.
 */
export function reasonClue(reason: ScoredReason): string {
  const { kind, delta, year } = reason;
  const when = (nearDayTag(reason) ?? 'on this day').toLowerCase();
  const dated = `${when}${Number.isInteger(year) ? ` in ${year}` : ''}`;
  if (kind === 'birth' || kind === 'death') {
    const who = CLUE_ROLES.get(reason.role ?? '') ?? 'Someone who worked on the film';
    const verb = kind === 'birth' ? 'was born' : 'died';
    return `${who} ${verb} ${dated}.`;
  }
  if (isReleaseKind(kind)) {
    const verb = releaseVerbs(reason)?.[0] ?? 'premiered';
    return `The film ${verb} ${dated}.`;
  }
  if (kind === 'story') {
    return delta === 0
      ? 'Part of its story takes place on this date.'
      : `Part of its story takes place on a nearby date (${when}).`;
  }
  if (reason.match || kind === 'holiday' || kind === 'thematic') {
    return delta === 0
      ? 'The film fits a special occasion on today’s calendar.'
      : `The film fits a special occasion ${when}.`;
  }
  return `The film is connected to an event ${dated}.`;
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
