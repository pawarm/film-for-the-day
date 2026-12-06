import type { TitleRecord } from './engine/types';

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function indexFilmSearch(titles: TitleRecord[]) {
  return titles.map((film) => ({
    film,
    fields: [film.title, film.title_pl, ...(film.directors ?? []), ...(film.cast ?? [])]
      .filter((name): name is string => !!name)
      .map(normalize),
  }));
}

/** Counts insertions, deletions, substitutions and adjacent transpositions. */
function typoDistance(query: string, word: string): number {
  let previous = Array.from({ length: word.length + 1 }, (_, index) => index);
  let beforePrevious = previous;
  for (let i = 1; i <= query.length; i++) {
    const row = [i];
    for (let j = 1; j <= word.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + Number(query[i - 1] !== word[j - 1]));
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

export function searchFilms(index: ReturnType<typeof indexFilmSearch>, text: string): TitleRecord[] {
  const trimmed = text.trim();
  if (!trimmed) return index.map(({ film }) => film);
  const query = normalize(trimmed);
  if (!query) return [];
  const direct = index.filter(({ film, fields }) =>
    film.id.includes(query) || fields.some((field) => field.includes(query))
  );
  if (direct.length) return direct.map(({ film }) => film);
  if (/^(tt)?\d+$/.test(query)) return [];

  const words = query.split(' ');
  if (words.every((word) => word.length < 4)) return [];
  return index
    .map(({ film, fields }) => ({
      film,
      score: Math.min(...fields.map((field) => phraseDistance(words, field))),
    }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => a.score - b.score)
    .map(({ film }) => film);
}
