/** The one line above the card that explains what a link did, if anything. */
export interface CardNotice {
  text: string;
  action: 'Show your list' | 'Dismiss';
  /** What the button clears. */
  clears: 'shared' | 'link' | 'date';
}

export interface CardNoticeInput {
  /** The shared film on this day, if a link brought one. */
  shared: { status: 'loading' | 'ready'; from: string; hasFilm: boolean } | null;
  /** The shared film has something on this day and takes the card. */
  showingShared: boolean;
  /** A link's list this browser doesn't have, when still on its day and fallback list. */
  missingList: string | null;
  /** A link's date that couldn't be read, when still on the day shown instead. */
  unreadDate: string | null;
  /** How the list on screen is named in a sentence: "the sample list", "your “Oscars”". */
  yourList: string;
}

/** Picks the notice to show, most pressing first: a shared film, a missing list, a bad date. */
export function cardNotice(input: CardNoticeInput): CardNotice | null {
  const { shared, showingShared, missingList, unreadDate, yourList } = input;
  const notMissing = (from: string) =>
    from === 'sample'
      ? `This link is for the sample list. Showing ${yourList} instead.`
      : `This link is for someone's “${from}” list, which lives in their browser. Showing ${yourList} instead.`;

  if (shared?.status === 'loading' && !shared.hasFilm) {
    return { text: 'Loading the film someone shared with you…', action: 'Show your list', clears: 'shared' };
  }
  if (shared && showingShared) {
    return {
      text: `Shared with you from someone's “${shared.from}” list.`,
      action: 'Show your list',
      clears: 'shared',
    };
  }
  if (shared) {
    // The film couldn't be fetched, or has nothing on this day.
    return { text: notMissing(shared.from), action: 'Dismiss', clears: 'shared' };
  }
  if (missingList) {
    return { text: notMissing(missingList), action: 'Dismiss', clears: 'link' };
  }
  if (unreadDate) {
    return {
      text: `This link's date, “${unreadDate}”, isn't a day on the calendar. Showing today instead.`,
      action: 'Dismiss',
      clears: 'date',
    };
  }
  return null;
}
