/**
 * Lists live in each browser, so a link's list may not exist where it's opened,
 * or a list there may share its name ("watchlist") but hold other films. These
 * helpers decide which list to show for a link, without saving that choice.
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

export interface LinkedListChoice {
  /** The list to show. */
  name: string;
  /** Set when the link named a list this browser doesn't have (or has under the same name with other films). */
  missing: string | null;
}

/** Your own list when no link says otherwise: the one you chose, then a watchlist, then the first. */
export function fallbackList(lists: ListOnHand[], remembered: string | null): string {
  if (remembered && lists.some((l) => l.name === remembered)) return remembered;
  if (lists.some((l) => l.name === 'watchlist')) return 'watchlist';
  return lists[0]?.name ?? 'sample';
}

/**
 * The list to show for a link. A list named by the link counts only when this
 * browser has it with the same films (a link without `v` trusts the name);
 * otherwise you see your own list and `missing` names the one the link meant.
 */
export function resolveLinkedList(
  link: { list: string | null; fingerprint: string | null },
  lists: ListOnHand[],
  remembered: string | null
): LinkedListChoice {
  if (link.list) {
    const here = lists.find((l) => l.name === link.list);
    if (here && (!link.fingerprint || link.fingerprint === here.fingerprint)) {
      return { name: here.name, missing: null };
    }
    return { name: fallbackList(lists, remembered), missing: link.list };
  }
  return { name: fallbackList(lists, remembered), missing: null };
}
