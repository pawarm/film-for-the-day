import { describe, expect, it } from 'vitest';
import { cardNotice, type CardNoticeInput } from './cardNotice';

const none: CardNoticeInput = {
  shared: null,
  showingShared: false,
  yourList: 'the sample list',
};

describe('cardNotice', () => {
  it('says nothing when a link did nothing unusual', () => {
    expect(cardNotice(none)).toBeNull();
  });

  it('says a shared film is loading, then where it came from', () => {
    expect(
      cardNotice({ ...none, shared: { status: 'loading', from: 'oscars', hasFilm: false } })
    ).toMatchObject({ text: 'Loading the film someone shared with you…' });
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
    });
  });

  it('leaves the list unnamed when the link carried only its films', () => {
    expect(
      cardNotice({
        ...none,
        shared: { status: 'ready', from: null, hasFilm: true },
        showingShared: true,
      })?.text
    ).toBe("Shared with you from someone else's list.");
    expect(
      cardNotice({ ...none, shared: { status: 'ready', from: null, hasFilm: true } })?.text
    ).toBe(
      "This link is for someone else's list, which lives in their browser. Showing the sample list instead."
    );
  });

  it('names the sample plainly, since it is in every browser', () => {
    expect(
      cardNotice({
        ...none,
        shared: { status: 'ready', from: 'sample', hasFilm: false },
        yourList: 'your “Oscars”',
      })?.text
    ).toBe('This link is for the sample list. Showing your “Oscars” instead.');
  });
});
