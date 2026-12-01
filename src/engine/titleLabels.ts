/**
 * Wikidata film labels sometimes keep a Wikipedia-style disambiguation suffix,
 * e.g. "Titanic (film 1997)" in Polish or "Halloween (2018 film)" in English.
 * Drop a trailing bracket that names the film or is only a year.
 */
const DISAMBIGUATION_RE = /\s*\((?:[^()]*\b(?:film|movie)\b[^()]*|\d{4})\)\s*$/i;

export function cleanFilmLabel(label: string): string;
export function cleanFilmLabel(label: string | null | undefined): string | null;
export function cleanFilmLabel(label: string | null | undefined): string | null {
  if (!label) return label ?? null;
  const cleaned = label.replace(DISAMBIGUATION_RE, '').trim();
  return cleaned || label;
}

/** Wikidata character items often keep a " (Disney character)" suffix. */
const CHARACTER_DISAMBIGUATION_RE = /\s*\([^)]*\bcharacter\b[^)]*\)\s*$/i;

export function cleanCharacterLabel(label: string | null | undefined): string | null {
  const t = (label || '').trim();
  if (!t) return null;
  const cleaned = t.replace(CHARACTER_DISAMBIGUATION_RE, '').trim();
  return cleaned || t;
}
