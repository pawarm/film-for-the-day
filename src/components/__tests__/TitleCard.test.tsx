// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayNav } from '../DayNav';
import { CardSkeleton, TitleCard } from '../TitleCard';
import { addDays, fmtDmy, todayCalDate, type CalDate } from '../../engine/calendar';
import type { NextMatch } from '../../engine/pick';
import type { PickResult, ScoredReason } from '../../engine/types';
import { factOrderKey } from '../../factOrder';
import { useFilmOrder } from '../../useFilmOrder';

afterEach(() => {
  cleanup();
  document.title = 'Film for the Day';
});

function reason(): ScoredReason {
  return {
    score: 10,
    delta: 0,
    kind: 'premiere',
    role: null,
    person: null,
    confidence: 'high',
    text: 'Premiere',
    description: null,
    release_stage: null,
    date: '11-28',
    year: 1995,
    age: 31,
    isStrongRound: true,
  } as ScoredReason;
}

function pick(title: string): PickResult {
  return {
    film: { id: title, title, year: 1995, type: 'movie', imdb_rating: 8, dates: [] },
    score: 10,
    reasons: [reason()],
    has_exact: true,
  };
}

function nearPick(title: string, delta: number): PickResult {
  const item = pick(title);
  item.has_exact = false;
  item.reasons = [{ ...reason(), delta }];
  return item;
}

function laterMatch(title: string, from: CalDate, daysAhead: number): NextMatch {
  return { date: addDays(from, daysAhead), daysAhead, pick: pick(title) };
}

function renderEmpty({
  picks = [],
  next = null,
  selectedDate,
  isToday,
  sampleSuggestion = null,
}: {
  picks?: PickResult[];
  next?: NextMatch | null;
  selectedDate: CalDate;
  isToday: boolean;
  sampleSuggestion?: PickResult | null;
}) {
  return render(
    <TitleCard
      picks={picks}
      next={next}
      sampleSuggestion={sampleSuggestion}
      selectedDate={selectedDate}
      isToday={isToday}
      showExtras
      homeRegion="WORLD"
      shareUrl="https://example.test"
      onShiftDay={() => {}}
      onJumpTo={() => {}}
    />
  );
}

function renderCard(
  picks: PickResult[],
  showExtras = true,
  homeRegion: 'WORLD' | 'PL' = 'WORLD'
) {
  return render(
    <TitleCard
      picks={picks}
      next={null}
      selectedDate={{ year: 2026, month: 11, day: 28 }}
      isToday
      showExtras={showExtras}
      homeRegion={homeRegion}
      shareUrl="https://example.test"
      onShiftDay={() => {}}
      onJumpTo={() => {}}
    />
  );
}

/** The card plus the day bar, as the app wires them. */
function WiredCard({
  picks,
  lead = null,
}: {
  picks: PickResult[];
  lead?: string | null;
}) {
  const ordered = useFilmOrder(picks, lead, 'day');
  return (
    <>
      <TitleCard
        picks={ordered.picks}
        next={null}
        selectedDate={{ year: 2026, month: 11, day: 28 }}
        isToday
        showExtras
        homeRegion="WORLD"
        shareUrl="https://example.test"
        onShiftDay={() => {}}
        onJumpTo={() => {}}
      />
      <DayNav
        canGoForward
        showExtras
        onToggleExtras={() => {}}
        onShiftDay={() => {}}
        others={ordered.others}
        onAnother={ordered.nextFilm}
      />
    </>
  );
}

function twoFactPick(): PickResult {
  const premiere = reason();
  premiere.score = 40;
  const birth: ScoredReason = {
    ...reason(),
    score: 20,
    kind: 'birth',
    role: 'director',
    person: 'Sidney Lumet',
    date: '06-25',
    year: 1924,
    age: 100,
  };
  return {
    film: {
      id: 'Heat',
      title: 'Heat',
      year: 1995,
      type: 'movie',
      imdb_rating: 8,
      directors: ['Sidney Lumet'],
      dates: [],
    },
    score: 40,
    reasons: [premiere, birth],
    has_exact: true,
  };
}

function RememberedCard({
  iso,
  mounted,
  showExtras,
}: {
  iso: string;
  mounted: boolean;
  showExtras: boolean;
}) {
  const [orders, setOrders] = useState<Record<string, string[]>>({});
  if (!mounted) return null;
  const key = factOrderKey('sample', iso, 'Heat');
  return (
    <TitleCard
      picks={[twoFactPick()]}
      next={null}
      selectedDate={{ year: 2026, month: 11, day: 28 }}
      isToday
      showExtras={showExtras}
      homeRegion="WORLD"
      shareUrl="https://example.test"
      factOrder={orders[key]}
      onFactOrder={(order) => setOrders((prev) => ({ ...prev, [key]: order }))}
      onShiftDay={() => {}}
      onJumpTo={() => {}}
    />
  );
}

const mainFact = () => document.querySelector('.card-reason')?.textContent ?? '';

describe('promoted fact', () => {
  it('keeps the promoted fact after hiding details and after leaving the card', () => {
    window.matchMedia = (() => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    const view = render(<RememberedCard iso="2026-11-28" mounted showExtras />);
    expect(mainFact()).toMatch(/Premiered 31 years ago today/);
    fireEvent.click(screen.getByRole('button', { name: /Sidney Lumet/ }));
    expect(mainFact()).toMatch(/Sidney Lumet/);
    expect(screen.getByRole('button', { name: /Premiered 31 years ago today/ })).toBeTruthy();

    view.rerender(<RememberedCard iso="2026-11-28" mounted showExtras={false} />);
    expect(screen.queryByRole('button', { name: /Premiered/ })).toBeNull();
    expect(mainFact()).toMatch(/Sidney Lumet/);

    view.rerender(<RememberedCard iso="2026-11-28" mounted showExtras />);
    expect(mainFact()).toMatch(/Sidney Lumet/);
    expect(screen.getByRole('button', { name: /Premiered 31 years ago today/ })).toBeTruthy();

    view.rerender(<RememberedCard iso="2026-11-28" mounted={false} showExtras />);
    expect(screen.queryByRole('heading', { name: 'Heat' })).toBeNull();
    view.rerender(<RememberedCard iso="2026-11-28" mounted showExtras />);
    expect(mainFact()).toMatch(/Sidney Lumet/);

    view.rerender(<RememberedCard iso="2026-12-01" mounted showExtras />);
    expect(mainFact()).toMatch(/Premiered 31 years ago today/);
    view.rerender(<RememberedCard iso="2026-11-28" mounted showExtras />);
    expect(mainFact()).toMatch(/Sidney Lumet/);
  });
});

describe('page title', () => {
  it('names the film on the card', () => {
    renderCard([pick('Heat')]);
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('follows the film the user brings to the front', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction')]} />);
    fireEvent.click(screen.getByRole('button', { name: /Also/ }));
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
  });

  it('names Hide details on the day bar', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat')]} />);
    const toggle = screen.getByRole('button', { name: 'Hide details' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('rotates through the other films and keeps them off the card', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction'), pick('Fargo')]} />);
    expect(screen.queryByText('Or')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pulp Fiction' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Also, Pulp Fiction' })).toBeTruthy();
    const another = screen.getByRole('button', { name: /Also/ });
    fireEvent.click(another);
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
    fireEvent.click(screen.getByRole('button', { name: /Also/ }));
    expect(document.title).toBe('Fargo — Film for the Day');
    fireEvent.click(screen.getByRole('button', { name: /Also/ }));
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('rotates back through the other films', () => {
    function Probe() {
      const ordered = useFilmOrder(
        [pick('Heat'), pick('Pulp Fiction'), pick('Fargo')],
        null,
        'day'
      );
      return (
        <>
          <h1>{ordered.picks[0].film.title}</h1>
          <button type="button" onClick={ordered.prevFilm}>
            Previous film
          </button>
        </>
      );
    }
    render(<Probe />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous film' }));
    expect(screen.getByRole('heading').textContent).toBe('Fargo');
    fireEvent.click(screen.getByRole('button', { name: 'Previous film' }));
    expect(screen.getByRole('heading').textContent).toBe('Pulp Fiction');
  });

  it('does not offer Also a film whose only reason is a voice actor', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const cinderella: PickResult = {
      film: {
        id: 'tt0042332',
        title: 'Cinderella',
        year: 1950,
        type: 'movie',
        imdb_rating: 7,
        dates: [],
        cast: ['Ilene Woods', 'Eleanor Audley', 'Luis van Rooten'],
      },
      score: 22,
      reasons: [{ ...reason(), kind: 'birth', role: 'voice', person: 'Luis van Rooten', score: 22 }],
      has_exact: true,
    };
    render(<WiredCard picks={[pick('Heat'), cinderella]} />);
    expect(screen.queryByRole('button', { name: /Also/ })).toBeNull();
  });

  it('starts from the film a link named', () => {
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction')]} lead="Pulp Fiction" />);
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
  });

  it('shows IMDb, Letterboxd and Copy link with the details', () => {
    const heat = pick('Heat');
    heat.film.id = 'tt0113277';
    renderCard([heat]);
    expect(screen.queryByRole('button', { name: 'All dates' })).toBeNull();
    expect(screen.getByRole('link', { name: /IMDb/ }).getAttribute('href')).toBe(
      'https://www.imdb.com/title/tt0113277/'
    );
    expect(screen.getByRole('link', { name: /Letterboxd/ }).getAttribute('href')).toBe(
      'https://letterboxd.com/imdb/tt0113277/'
    );
    expect(screen.queryByRole('link', { name: /Filmweb/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it('adds Filmweb for a Polish home when the film has a page', () => {
    const heat = pick('Heat');
    heat.film.id = 'tt0113277';
    heat.film.links = { filmweb: 'https://www.filmweb.pl/film?Id=1064' };
    renderCard([heat], true, 'PL');
    expect(screen.getByRole('link', { name: /Filmweb/ }).getAttribute('href')).toBe(
      'https://www.filmweb.pl/film?Id=1064'
    );
  });

  it('names a director once', () => {
    const dances = pick('Dances with Wolves');
    dances.film.directors = ['Kevin Costner', 'Kevin Costner'];
    dances.film.writers = ['Michael Blake'];
    renderCard([dances]);
    expect(screen.getByText('1995 · Kevin Costner')).toBeTruthy();
  });

  it('hides those links when details are hidden, and keeps the year', () => {
    renderCard([pick('Heat')], false);
    expect(screen.queryByRole('link', { name: /IMDb/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Letterboxd/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Filmweb/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeTruthy();
    expect(screen.getByText('1995')).toBeTruthy();
  });

  it('still offers Copy link when the day has no film', () => {
    renderCard([], false);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('stays the site name when the day has no film', () => {
    renderCard([]);
    expect(document.title).toBe('Film for the Day');
  });

  it('keeps the card shape while the film is still unknown', () => {
    const view = render(<CardSkeleton />);
    const card = view.container.querySelector('.card');
    expect(card?.getAttribute('aria-busy')).toBe('true');
    expect(card?.querySelector('.skeleton-title')).toBeTruthy();
    expect(card?.querySelectorAll('.skeleton-reason').length).toBe(2);
    expect(card?.querySelector('.skeleton-meta')).toBeTruthy();
    expect(document.title).toBe('Film for the Day');
  });

  it("uses a shared film's title while the rest of the card is still loading", () => {
    render(<CardSkeleton title="Heat" year={1995} />);
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('puts the site name back when the card goes away', () => {
    const view = renderCard([pick('Heat')]);
    view.unmount();
    expect(document.title).toBe('Film for the Day');
  });
});

describe('Share', () => {
  const originals = {
    share: Object.getOwnPropertyDescriptor(navigator, 'share'),
    canShare: Object.getOwnPropertyDescriptor(navigator, 'canShare'),
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
  };

  afterEach(() => {
    vi.restoreAllMocks();
    for (const [key, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(navigator, key, descriptor);
      else Reflect.deleteProperty(navigator, key);
    }
  });

  function allowShare(share: (data: ShareData) => Promise<void>, canShare: boolean | null = true) {
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: share });
    if (canShare === null) {
      Reflect.deleteProperty(navigator, 'canShare');
    } else {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        writable: true,
        value: () => canShare,
      });
    }
  }

  function follows(earlier: HTMLElement, later: HTMLElement) {
    return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }

  it('offers Share ahead of Copy link when the browser can share', () => {
    allowShare(vi.fn());
    renderCard([pick('Heat')]);
    const share = screen.getByRole('button', { name: 'Share' });
    const copy = screen.getByRole('button', { name: 'Copy link' });
    expect(follows(share, copy)).toBe(true);
  });

  it('stays hidden when the browser refuses this link', () => {
    allowShare(vi.fn(), false);
    renderCard([pick('Heat')]);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('offers Share on an empty day, named for the site', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    allowShare(share, null);
    renderCard([]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    });
    expect(share).toHaveBeenCalledWith({ title: 'Film for the Day', url: 'https://example.test' });
  });

  it('sends the film title and the link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    allowShare(share);
    renderCard([pick('Heat')]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    });
    expect(share).toHaveBeenCalledWith({
      title: 'Heat — Film for the Day',
      url: 'https://example.test',
    });
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('leaves the row alone when the sheet is dismissed', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    allowShare(vi.fn().mockRejectedValue(new DOMException('dismissed', 'AbortError')));
    renderCard([pick('Heat')]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('says so next to Copy link when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) },
    });
    renderCard([pick('Heat')]);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect((await screen.findByRole('status')).textContent).toBe("Couldn't copy");
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('copies the link when sharing fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    allowShare(vi.fn().mockRejectedValue(new DOMException('blocked', 'NotAllowedError')));
    renderCard([pick('Heat')]);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('https://example.test');
  });

  it('hides Share with the other details', () => {
    allowShare(vi.fn());
    renderCard([pick('Heat')], false);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });
});

describe('empty day', () => {
  it('does not name a later film, and does not claim the year is empty', () => {
    const today = todayCalDate();
    renderEmpty({
      next: laterMatch('Network', today, 16),
      selectedDate: today,
      isToday: true,
      sampleSuggestion: pick('Heat'),
    });
    expect(screen.getByRole('heading', { name: 'No match today.' })).toBeTruthy();
    expect(screen.queryByText(/Next:/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
    expect(screen.queryByText(/in 16 days/)).toBeNull();
    expect(screen.queryByText(/coming year/)).toBeNull();
    expect(screen.getByRole('region', { name: 'From the sample list' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Heat on IMDb' })).toBeTruthy();
  });

  it('does not name tomorrow’s film', () => {
    const today = todayCalDate();
    renderEmpty({
      picks: [nearPick('Network', 1)],
      selectedDate: today,
      isToday: true,
    });
    expect(screen.getByRole('heading', { name: 'No match today.' })).toBeTruthy();
    expect(screen.queryByText(/Closest:/)).toBeNull();
    expect(screen.queryByText(/tomorrow/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
    expect(screen.queryByText(/coming year/)).toBeNull();
  });

  it('keeps a past neighbor and does not add a later film under it', () => {
    const today = todayCalDate();
    renderEmpty({
      picks: [nearPick('Godzilla Minus One', -1)],
      next: laterMatch('Network', today, 16),
      selectedDate: today,
      isToday: true,
    });
    expect(screen.getByRole('button', { name: 'Godzilla Minus One, yesterday.' })).toBeTruthy();
    expect(screen.queryByText(/Next:/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
  });

  it('uses the past neighbor when the ranked one is tomorrow', () => {
    const today = todayCalDate();
    renderEmpty({
      picks: [nearPick('Network', 1), nearPick('Godzilla Minus One', -1)],
      selectedDate: today,
      isToday: true,
    });
    expect(screen.getByRole('button', { name: 'Godzilla Minus One, yesterday.' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
    expect(screen.queryByText(/Next:/)).toBeNull();
    expect(screen.queryByText(/coming year/)).toBeNull();
  });

  it('keeps the day after when that day is still today', () => {
    const today = todayCalDate();
    renderEmpty({
      picks: [nearPick('Heat', 1)],
      selectedDate: addDays(today, -1),
      isToday: false,
    });
    expect(screen.getByRole('button', { name: 'Heat, the day after.' })).toBeTruthy();
  });

  it('does not name the day after when that day is still ahead', () => {
    const today = todayCalDate();
    const tomorrow = addDays(today, 1);
    renderEmpty({
      picks: [nearPick('Network', 1)],
      selectedDate: tomorrow,
      isToday: false,
    });
    expect(
      screen.getByRole('heading', { name: `No match for ${fmtDmy(tomorrow.day, tomorrow.month)}.` })
    ).toBeTruthy();
    expect(screen.queryByText(/the day after/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
    expect(screen.queryByText(/coming year/)).toBeNull();
  });

  it('says so when the coming year really has no dates', () => {
    renderEmpty({ selectedDate: todayCalDate(), isToday: true });
    expect(screen.getByText('This list has no dates in the coming year.')).toBeTruthy();
  });

  it('keeps the comma with the closest film', () => {
    const near = pick('Godzilla Minus One');
    near.has_exact = false;
    near.reasons = [{ ...reason(), delta: -1 }];
    render(
      <TitleCard
        picks={[near]}
        next={null}
        selectedDate={{ year: 2026, month: 12, day: 2 }}
        isToday={false}
        showExtras
        homeRegion="WORLD"
        shareUrl="https://example.test"
        onShiftDay={() => {}}
        onJumpTo={() => {}}
      />
    );
    const jump = screen.getByRole('button', { name: 'Godzilla Minus One, the day before.' });
    expect(jump.querySelector('.card-reason-unit')?.textContent).toBe('One, the day before.');
  });
});
