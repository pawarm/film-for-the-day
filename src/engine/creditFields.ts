/**
 * The credit fields a film record holds, in the order they're read. Kept apart
 * from the Wikidata client so the title card can use them without loading it.
 */
export const CREDIT_FIELDS = [
  'directors',
  'writers',
  'composers',
  'cast',
  'authors',
  'cinematographers',
  'editors',
  'producers',
] as const;
export type CreditField = (typeof CREDIT_FIELDS)[number];
