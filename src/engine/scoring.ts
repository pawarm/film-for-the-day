/**
 * How much each date counts towards picking a film for a day: base weights by
 * kind and role, round-anniversary bonuses, and combining several reasons.
 */
import { addDays, anniversaryAge, parseMmdd, type CalDate } from './calendar';
import {
  countryFromRelease,
  DEFAULT_HOME_REGION,
  isNationalReleaseKind,
  isReleaseKind,
  nationalReleaseWeight,
  type HomeRegion,
} from './region';
import type { DateEntry, ScoredReason } from './types';

export const STRONG_ROUNDS = new Set([5, 10, 25, 50, 75, 100]);

export const SOFT_ROUNDS = new Set([20, 30, 40, 60, 80, 150, 200]);

export const KIND_BASE: Record<string, number> = {
  premiere: 55,
  release_pl: 50,
  release_us: 42,
  release_gb: 50,
  release_imdb: 40,
  birth: 0,
  death: 0,
  story: 58,
  event: 58,
  // A day the film belongs to (Christmas for a Christmas classic, Pi Day for Pi):
  // above an ordinary premiere anniversary (55), below a story date (58) or a
  // holiday the film is set on (60). Weaker ties carry medium confidence (42).
  thematic: 56,
  // A film set on a holiday is the strongest reason to watch it that day: on the
  // day itself it should beat any anniversary that isn't a round number (premiere
  // 55, story 58), and still lose to round ones (a 25th premiere scores 95).
  holiday: 60,
};

export const ROLE_BIRTH: Record<string, number> = {
  director: 48,
  writer: 36,
  composer: 34,
  cast: 22,
  voice: 22,
  author: 36,
  cinematographer: 28,
  editor: 24,
  producer: 24,
};

export const ROLE_DEATH: Record<string, number> = {
  director: 52,
  writer: 38,
  composer: 36,
  cast: 24,
  voice: 24,
  author: 38,
  cinematographer: 30,
  editor: 26,
  producer: 26,
};

export const CONF_MULT: Record<string, number> = {
  high: 1.0,
  medium: 0.75,
  low: 0.5,
};

export function scoreItem(
  item: DateEntry,
  on: CalDate,
  delta: number,
  region: HomeRegion = DEFAULT_HOME_REGION
): number {
  const kind = item.kind;
  const role = item.role || null;
  const conf = CONF_MULT[item.confidence || 'high'] ?? 1.0;
  const [month, day] = parseMmdd(item.date);
  const year = item.year;

  let base: number;
  if (kind === 'birth') {
    base = role ? (ROLE_BIRTH[role] ?? 20) : 20;
  } else if (kind === 'death') {
    base = role ? (ROLE_DEATH[role] ?? 22) : 22;
  } else if (isNationalReleaseKind(kind)) {
    base = nationalReleaseWeight(countryFromRelease(item), region);
  } else {
    base = KIND_BASE[kind] ?? 20;
  }

  let bonus = 0;
  const occ = addDays(on, delta);
  const age = month && day ? anniversaryAge(year, month, day, occ) : null;
  if (month && day && year !== null && year !== undefined && age !== null) {
    const isRelease = isReleaseKind(kind);
    if (age === 0 && isRelease) {
      bonus += 25;
    }
    if (STRONG_ROUNDS.has(age)) {
      if (isRelease) {
        bonus += age === 25 || age === 50 || age === 75 || age === 100 ? 40 : 30;
      } else {
        bonus += 18;
      }
    } else if (SOFT_ROUNDS.has(age)) {
      bonus += 8;
    }
  }

  const score = (base + bonus) * conf;
  if (delta === 0) return score;
  const absDelta = Math.abs(delta);
  const decay = absDelta === 1 ? 0.45 : absDelta === 2 ? 0.25 : 0.1;
  return score * decay;
}

/** The strongest reason in each group, highest score first. */
export function strongestBy(
  reasons: ScoredReason[],
  keyOf: (r: ScoredReason) => string
): ScoredReason[] {
  const best = new Map<string, ScoredReason>();
  for (const r of reasons) {
    const key = keyOf(r);
    const prev = best.get(key);
    if (prev === undefined || r.score > prev.score) {
      best.set(key, r);
    }
  }
  return Array.from(best.values()).sort((a, b) => b.score - a.score);
}

export function dayKey(r: ScoredReason): string {
  return `${r.date ?? ''}|${r.delta}`;
}

/** For scoring, everything on one calendar day counts once, by its strongest reason. */
export function totalScore(reasons: ScoredReason[]): number {
  const scores = strongestBy(reasons, dayKey).map((r) => r.score);
  if (scores.length === 0) return 0.0;
  const restSum = scores.slice(1).reduce((acc, v) => acc + v, 0);
  return scores[0] + 0.3 * restSum;
}
