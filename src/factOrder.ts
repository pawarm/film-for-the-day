/**
 * Where a promoted fact is remembered: one order per list, day, and film.
 * Leaving the card and coming back uses the same key, so the promotion stays.
 * Another day, list, or film has its own.
 */
export function factOrderKey(listName: string, iso: string, filmId: string): string {
  return `${listName}|${iso}|${filmId}`;
}
