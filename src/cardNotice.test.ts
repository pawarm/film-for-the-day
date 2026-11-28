import { describe, expect, it } from 'vitest';
import { cardNotice, type CardNoticeInput } from './cardNotice';

const none: CardNoticeInput = {
  shared: null,
  showingShared: false,
  missingList: null,
  unreadDate: null,
  yourList: 'the sample list',
};

describe('cardNotice', () => {
  it('says nothing when a link did nothing unusual', () => {
    expect(cardNotice(none)).toBeNull();
  });

  it('says a shared film is loading, then where it came from', () => {
    expect(
      cardNotice({ ...none, shared: { status: 'loading', from: 'oscars', hasFilm: false } })
    ).toMatchObject({ text: 'Loading the film someone shared with you…', clears: 'shared' });
    expect(
      cardNotice({
        ...none,
        shared: { status: 'ready', from: 'oscars', hasFilm: true },
        showingShared: true,
      })
    ).toMatchObject({
      text: "Shared with you from someone's “oscars” list.",
      action: 'Show your list',
    });
  });

  it('falls back to your list when the shared film has nothing on the day', () => {
    expect(
      cardNotice({ ...none, shared: { status: 'ready', from: 'oscars', hasFilm: true } })
    ).toMatchObject({
      text: "This link is for someone's “oscars” list, which lives in their browser. Showing the sample list instead.",
      action: 'Dismiss',
      clears: 'shared',
    });
  });

  it('names a missing list before an unreadable date', () => {
    const both = cardNotice({ ...none, missingList: 'nope', unreadDate: 'garbage' });
    expect(both).toMatchObject({ clears: 'link' });
    expect(both?.text).toContain('“nope”');
    expect(cardNotice({ ...none, unreadDate: 'garbage' })).toMatchObject({
      text: "This link's date, “garbage”, isn't a day on the calendar. Showing today instead.",
      clears: 'date',
    });
  });

  it('names the sample plainly, since it is in every browser', () => {
    expect(cardNotice({ ...none, missingList: 'sample', yourList: 'your “Oscars”' })?.text).toBe(
      'This link is for the sample list. Showing your “Oscars” instead.'
    );
  });
});
