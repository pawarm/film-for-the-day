import { addDate, isDay, mmdd } from './dateEntry';
import { fmtDmy } from './pick';
import type { DateEntry, ParsedIsoDate, PersonCacheRecord, PersonCredit } from './types';

/** Cast and crew: their names, and the birth and death dates a film gets from them. */

function personInfo(
  p: PersonCredit,
  people: Record<string, PersonCacheRecord>
): PersonCacheRecord | null {
  if (p.nconst && people[p.nconst]) return people[p.nconst];
  if (p.qid && people[p.qid]) return people[p.qid];
  if (p.tmdb_id && people[`tmdb:${p.tmdb_id}`]) return people[`tmdb:${p.tmdb_id}`];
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
  roleKey: 'director' | 'writer' | 'composer' | 'cast',
  people: Record<string, PersonCacheRecord>,
  looked?: Set<string>,
  matched?: Set<string>
): void {
  const personKey = p.nconst || p.qid || (p.tmdb_id ? `tmdb:${p.tmdb_id}` : null);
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

export function mergePeople(
  lists: Array<PersonCredit[] | undefined | null>,
  limit?: number
): PersonCredit[] {
  const seen = new Set<string>();
  const out: PersonCredit[] = [];
  for (const lst of lists) {
    for (const p of lst || []) {
      const key = p.nconst || p.qid || (p.tmdb_id ? `tmdb:${p.tmdb_id}` : null) || p.name;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(p);
      if (limit && out.length >= limit) return out;
    }
  }
  return out;
}
