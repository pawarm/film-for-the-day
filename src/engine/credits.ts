import { addDate, isDay, mmdd } from './dateEntry';
import { fmtDmy } from './calendar';
import type { DateEntry, ParsedIsoDate, PersonCacheRecord, PersonCredit, PersonRole } from './types';

/** Cast and crew: their names, and the birth and death dates a film gets from them. */

function personInfo(
  p: PersonCredit,
  people: Record<string, PersonCacheRecord>
): PersonCacheRecord | null {
  if (p.nconst && people[p.nconst]) return people[p.nconst];
  if (p.qid && people[p.qid]) return people[p.qid];
  if (p.nconst) {
    for (const rec of Object.values(people)) {
      if (rec.nconst === p.nconst) return rec;
    }
  }
  return null;
}

/** Older caches hold bare Q-ids where Wikidata had no English or Polish name. */
function usableName(name: string | null | undefined): string | null {
  const n = (name || '').trim();
  return n && !/^Q\d+$/.test(n) ? n : null;
}

/** The person's display name: the people cache first, then the credit itself. */
export function creditName(
  p: PersonCredit,
  people: Record<string, PersonCacheRecord>
): string | null {
  const info = personInfo(p, people);
  return usableName(info && !info.unmatched ? info.name : null) || usableName(p.name);
}

export function emitPerson(
  dates: DateEntry[],
  p: PersonCredit,
  roleKey: Exclude<PersonRole, 'voice' | null>,
  people: Record<string, PersonCacheRecord>,
  looked?: Set<string>,
  matched?: Set<string>
): void {
  const personKey = p.nconst || p.qid;
  const name = creditName(p, people);
  if (personKey && looked) looked.add(personKey);

  const info = personInfo(p, people);
  let birth: ParsedIsoDate | null | undefined;
  let death: ParsedIsoDate | null | undefined;
  let bp: number | null | undefined;
  let dp: number | null | undefined;

  if (info && !info.unmatched) {
    if (personKey && matched) matched.add(personKey);
    birth = info.birth;
    death = info.death;
    bp = info.birth_precision;
    dp = info.death_precision;
  } else {
    birth = p.birth;
    death = p.death;
    bp = p.birth_precision;
    dp = p.death_precision;
  }

  // Without a name the sentence would read "null was born…"; skip the person.
  if (!name) return;
  const role = roleKey === 'cast' && p.voice ? 'voice' : roleKey;

  if (isDay(birth, bp) && !(birth.month === 1 && birth.day === 1)) {
    addDate(dates, {
      date: mmdd(birth.month, birth.day),
      year: birth.year,
      kind: 'birth',
      description: `${name} was born ${fmtDmy(birth.day, birth.month, birth.year)}`,
      person: name,
      role,
      confidence: 'high',
      source: 'wikidata',
    });
  }

  if (isDay(death, dp) && !(death.month === 1 && death.day === 1)) {
    addDate(dates, {
      date: mmdd(death.month, death.day),
      year: death.year,
      kind: 'death',
      description: `${name} died ${fmtDmy(death.day, death.month, death.year)}`,
      person: name,
      role,
      confidence: 'high',
      source: 'wikidata',
    });
  }
}

/** A name to compare people by: case and spacing aside, and never a bare Q-id. */
function nameKey(name: string | null | undefined): string | null {
  const n = usableName(name);
  return n ? n.toLowerCase().replace(/\s+/g, ' ') : null;
}

/**
 * One person, recorded twice. Shared IMDb or Wikidata ids decide it. A credit
 * that has neither id matches on the name, which is how a list's "Kevin
 * Costner" meets Wikidata's Kevin Costner. Two identified people who share a
 * name stay two people.
 */
function samePerson(a: PersonCredit, b: PersonCredit): boolean {
  if (a.nconst && b.nconst) return a.nconst === b.nconst;
  if (a.qid && b.qid) return a.qid === b.qid;
  const an = nameKey(a.name);
  const bn = nameKey(b.name);
  return Boolean(an && an === bn);
}

/** Fill in ids and dates the first credit lacked, so a bare name still resolves. */
function absorb(kept: PersonCredit, incoming: PersonCredit): void {
  if (!kept.nconst && incoming.nconst) kept.nconst = incoming.nconst;
  if (!kept.qid && incoming.qid) kept.qid = incoming.qid;
  if (!kept.name && incoming.name) kept.name = incoming.name;
  if ((kept.order === null || kept.order === undefined) && incoming.order != null) {
    kept.order = incoming.order;
  }
  if (incoming.voice) kept.voice = true;
  if (!kept.birth && incoming.birth) {
    kept.birth = incoming.birth;
    kept.birth_precision = incoming.birth_precision;
  }
  if (!kept.death && incoming.death) {
    kept.death = incoming.death;
    kept.death_precision = incoming.death_precision;
  }
}

export function mergePeople(
  lists: Array<PersonCredit[] | undefined | null>,
  limit?: number
): PersonCredit[] {
  const out: PersonCredit[] = [];
  for (const lst of lists) {
    for (const p of lst || []) {
      if (!p.nconst && !p.qid && !nameKey(p.name)) continue;
      const match = out.find((kept) => samePerson(kept, p));
      if (match) {
        absorb(match, p);
        continue;
      }
      out.push({ ...p });
      if (limit && out.length >= limit) return out;
    }
  }
  return out;
}

/** The same display name once, in first-seen order. */
export function uniqueNames(names: readonly (string | null | undefined)[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names || []) {
    const shown = usableName(name);
    const key = nameKey(shown);
    if (!shown || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(shown);
  }
  return out;
}

/**
 * The short credit on the card and in the list: the first two directors. When
 * the directors and the writers are the same one or two people, one phrase
 * covers both jobs. A repeated name counts once.
 */
export function creditByline(
  directors?: readonly string[] | null,
  writers?: readonly string[] | null
): string | null {
  const directed = uniqueNames(directors);
  const shown = directed.slice(0, 2);
  if (shown.length === 0) return null;
  const wrote = uniqueNames(writers);
  // The same people, whatever order they were credited in.
  const samePeople =
    directed.length <= 2 &&
    wrote.length === directed.length &&
    directed.every((name) => wrote.some((w) => nameKey(w) === nameKey(name)));
  if (!samePeople) return shown.join(', ');
  const people = shown.length === 1 ? shown[0] : `${shown[0]} and ${shown[1]}`;
  return `Written and directed by ${people}`;
}
