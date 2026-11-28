/** The one line above the card about a film someone shared; its button clears the shared film. */
export interface CardNotice {
  text: string;
  action: 'Show your list' | 'Dismiss';
}

export interface CardNoticeInput {
  /** The shared film on this day, if a link brought one. */
  shared: { status: 'loading' | 'ready'; from: string; hasFilm: boolean } | null;
  /** The shared film has something on this day and takes the card. */
  showingShared: boolean;
  /** How the list on screen is named in a sentence: "the sample list", "your “Oscars”". */
  yourList: string;
}

/** The notice for a shared film: loading, showing, or with nothing on this day. */
export function cardNotice(input: CardNoticeInput): CardNotice | null {
  const { shared, showingShared, yourList } = input;
  if (!shared) return null;

  if (shared.status === 'loading' && !shared.hasFilm) {
    return { text: 'Loading the film someone shared with you…', action: 'Show your list' };
  }
  if (showingShared) {
    return {
      text: `Shared with you from someone's “${shared.from}” list.`,
      action: 'Show your list',
    };
  }
  // The film couldn't be fetched, or has nothing on this day.
  const text =
    shared.from === 'sample'
      ? `This link is for the sample list. Showing ${yourList} instead.`
      : `This link is for someone's “${shared.from}” list, which lives in their browser. Showing ${yourList} instead.`;
  return { text, action: 'Dismiss' };
}
