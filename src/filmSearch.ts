import type { TitleRecord } from './engine/types';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function indexFilmSearch(titles: TitleRecord[]) {
  return titles.map((film) => ({
    film,
    fields: [
      // The original title too, so "Der Untergang" still finds Downfall.
      ...[film.title, film.title_pl, film.original_title]
        .filter((title): title is string => !!title)
        .map((title) => ({ text: normalize(title), credit: null })),
      ...[...(film.directors ?? []), ...(film.cast ?? [])]
        .filter(Boolean)
        .map((credit) => ({ text: normalize(credit), credit })),
    ],
  }));
}

/** Counts insertions, deletions, substitutions and adjacent transpositions. */
function typoDistance(query: string, word: string): number {
  let previous = Array.from({ length: word.length + 1 }, (_, index) => index);
  let beforePrevious = previous;
  for (let i = 1; i <= query.length; i++) {
    const row = [i];
    for (let j = 1; j <= word.length; j++) {
      row[j] = Math.min(
        row[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + Number(query[i - 1] !== word[j - 1])
      );
      if (i > 1 && j > 1 && query[i - 1] === word[j - 2] && query[i - 2] === word[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[word.length];
}

function wordDistance(query: string, word: string): number {
  if (word.startsWith(query)) return 0;
  const limit = query.length >= 8 ? 2 : query.length >= 4 ? 1 : 0;
  if (!limit || Math.abs(query.length - word.length) > limit) return Infinity;
  const distance = typoDistance(query, word);
  return distance <= limit ? distance : Infinity;
}

function phraseDistance(query: string[], field: string): number {
  const words = field.split(' ');
  let best = Infinity;
  for (let start = 0; start + query.length <= words.length; start++) {
    let score = 0;
    for (let offset = 0; offset < query.length && score < best; offset++) {
      score += wordDistance(query[offset], words[start + offset]);
    }
    best = Math.min(best, score);
  }
  return best;
}

export function searchFilms(index: ReturnType<typeof indexFilmSearch>, text: string) {
  const trimmed = text.trim();
  if (!trimmed) return index.map(({ film }) => ({ film, credit: null }));
  const query = normalize(trimmed);
  if (!query) return [];
  const direct = index.flatMap(({ film, fields }) => {
    const field = fields.find((field) => field.text.includes(query));
    return field || film.id.includes(query) ? [{ film, credit: field?.credit ?? null }] : [];
  });
  if (direct.length) return direct;
  if (/^(tt)?\d+$/.test(query)) return [];

  const words = query.split(' ');
  if (words.every((word) => word.length < 4)) return [];
  return index
    .map(({ film, fields }) => {
      let score = Infinity;
      let credit: string | null = null;
      for (const field of fields) {
        const distance = phraseDistance(words, field.text);
        if (distance < score) {
          score = distance;
          credit = field.credit;
        }
      }
      return { film, credit, score };
    })
    .filter((result) => Number.isFinite(result.score))
    .sort((a, b) => a.score - b.score);
}
