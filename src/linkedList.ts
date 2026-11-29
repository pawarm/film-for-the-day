/**
 * Lists live in each browser, so a link's films may not be the ones where it's
 * opened. Older links also named the list. These helpers tell whether a link's
 * list is the one this browser shows.
 */

/** Which films a list holds, in a few characters: the same films give the same value. */
export function listFingerprint(titles: ReadonlyArray<{ id?: string | null }>): string {
  const ids = titles
    .map((t) => t.id)
    .filter((id): id is string => Boolean(id))
    .sort();
  // djb2 over the sorted ids; 32 bits as base 36 is at most 7 characters.
  let h = 5381;
  for (const id of ids) {
    for (let i = 0; i < id.length; i++) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
    h = ((h * 33) ^ 44) >>> 0; // a comma between ids
  }
  return h.toString(36);
}

export interface ListOnHand {
  name: string;
  fingerprint: string;
}

/**
 * The list a link meant, when it isn't the one on hand (by name, or by films
 * when the link has a fingerprint). Null when it is, or the link says nothing
 * to compare. `name` is what the link called it; a link that only carries the
 * films has none.
 */
export function missingLinkedList(
  link: { list: string | null; fingerprint: string | null },
  onHand: ListOnHand
): { name: string | null } | null {
  if (!link.list && !link.fingerprint) return null;
  const sameName = !link.list || link.list === onHand.name;
  const sameFilms = !link.fingerprint || link.fingerprint === onHand.fingerprint;
  if (sameName && sameFilms) return null;
  return { name: link.list };
}
