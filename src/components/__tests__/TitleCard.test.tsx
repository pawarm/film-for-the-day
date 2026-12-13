// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayNav } from '../DayNav';
import { CardSkeleton, TitleCard } from '../TitleCard';
import { addDays, fmtDmy, todayCalDate, type CalDate } from '../../engine/calendar';
import type { PickResult, ScoredReason } from '../../engine/types';
import { dayFilms } from '../../cardContent';

vi.mock('../../../data/film-charts.json', () => ({
  default: {
    IMDb: { name: 'IMDb Top 250', date: '29 November 2026', ranks: { tt0113277: 34 } },
    TMDB: { name: 'TMDB Top Rated Movies', date: '29 November 2026', ranks: { tt0113277: 72 } },
    Filmweb: { name: 'Filmweb World', date: '28 November 2026', ranks: { tt0113277: 65 } },
  },
}));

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

function renderEmpty({
  picks = [],
  selectedDate,
  isToday,
  source,
}: {
  picks?: PickResult[];
  selectedDate: CalDate;
  isToday: boolean;
  source?: string;
}) {
  return render(
    <TitleCard
      picks={picks}
      source={source}
      selectedDate={selectedDate}
      isToday={isToday}
      homeRegion="WORLD"
      shareUrl="https://example.test"
      onShiftDay={() => {}}
      onJumpTo={() => {}}
    />
  );
}

function renderCard(picks: PickResult[], homeRegion: 'WORLD' | 'PL' = 'WORLD') {
  return render(
    <TitleCard
      picks={picks}
      selectedDate={{ year: 2026, month: 11, day: 28 }}
      isToday
      homeRegion={homeRegion}
      shareUrl="https://example.test"
      onShiftDay={() => {}}
      onJumpTo={() => {}}
    />
  );
}

/** The card plus the day bar, as the app wires them. */
function WiredCard({ picks, lead = null }: { picks: PickResult[]; lead?: string | null }) {
  const [seen, setSeen] = useState<string[]>([]);
  const available = dayFilms(picks).filter((pick) => !seen.includes(pick.film.id));
  const named = available.find((pick) => pick.film.id === lead);
  const orderedPicks = named ? [named, ...available.filter((pick) => pick !== named)] : available;
  return (
    <>
      <TitleCard
        picks={orderedPicks}
        selectedDate={{ year: 2026, month: 11, day: 28 }}
        isToday
        homeRegion="WORLD"
        shareUrl="https://example.test"
        onShiftDay={() => {}}
        onJumpTo={() => {}}
        onWatched={
          orderedPicks[0] ? () => setSeen((ids) => [...ids, orderedPicks[0].film.id]) : undefined
        }
      />
      <DayNav canGoBack canGoForward onShiftDay={() => {}} />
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

it('renders secondary facts as text alongside the leading reason', () => {
  render(<WiredCard picks={[twoFactPick()]} />);
  const main = document.querySelector('.card-reason');
  const extra = document.querySelector('.card-reason-extra');
  expect(main?.textContent).toMatch(/Premiered 31 years ago today/);
  expect(extra?.tagName).toBe('P');
  expect(extra?.textContent).toMatch(/Sidney Lumet/);
});

describe('page title', () => {
  it('names the film on the card', () => {
    renderCard([pick('Heat')]);
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('follows the film the user brings to the front', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction')]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Watched' }));
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
  });

  it('reveals each film only after marking the previous one as seen', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction'), pick('Fargo')]} />);
    expect(screen.queryByText('Or')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pulp Fiction' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Watched' })).toBeTruthy();
    const another = screen.getByRole('button', { name: 'Watched' });
    fireEvent.click(another);
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
    fireEvent.click(screen.getByRole('button', { name: 'Watched' }));
    expect(document.title).toBe('Fargo — Film for the Day');
    fireEvent.click(screen.getByRole('button', { name: 'Watched' }));
    expect(document.title).toBe('Film for the Day');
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
    expect(screen.getByRole('button', { name: 'Copy film link' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share film' })).toBeNull();
  });

  it('keeps chart positions separate from the source and only shows them for linked services', () => {
    const heat = pick('Heat');
    heat.film.id = 'tt0113277';
    const tmdb = 'https://www.themoviedb.org/movie/949';
    heat.film.links = { tmdb, filmweb: 'https://www.filmweb.pl/film?Id=1064' };
    renderEmpty({
      picks: [heat],
      source: 'Your list',
      selectedDate: todayCalDate(),
      isToday: true,
    });
    expect(screen.getByText('From your list')).toBeTruthy();
    expect(screen.queryByText('#65')).toBeNull();
    expect(screen.getByRole('link', { name: 'TMDB' }).getAttribute('href')).toBe(tmdb);
    expect(screen.getByText('#72')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Letterboxd' })).toBeTruthy();
    const explanation = '#34 in IMDb Top 250 · 29 November 2026';
    const rank = screen.getByRole('button', { name: explanation });
    expect(rank.textContent).toBe('#34');
    expect(screen.queryByText(explanation)).toBeNull();
    fireEvent.click(rank);
    expect(screen.getByText(explanation)).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText(explanation)).toBeNull();
    act(() => rank.focus());
    expect(screen.getByText(explanation)).toBeTruthy();
    act(() => rank.blur());
    expect(screen.queryByText(explanation)).toBeNull();
  });

  it('adds Filmweb for a Polish home when the film has a page', () => {
    const heat = pick('Heat');
    heat.film.id = 'tt0113277';
    heat.film.links = { filmweb: 'https://www.filmweb.pl/film?Id=1064' };
    renderCard([heat], 'PL');
    expect(screen.getByText('#65')).toBeTruthy();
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

  it('still offers Copy link when the day has no film', () => {
    renderCard([]);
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

  it('offers only Share when the browser can share', () => {
    allowShare(vi.fn());
    renderCard([pick('Heat')]);
    expect(screen.getByRole('button', { name: 'Share film' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy film link' })).toBeNull();
  });

  it('stays hidden when the browser refuses this link', () => {
    allowShare(vi.fn(), false);
    renderCard([pick('Heat')]);
    expect(screen.queryByRole('button', { name: 'Share film' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy film link' })).toBeTruthy();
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
      fireEvent.click(screen.getByRole('button', { name: 'Share film' }));
    });
    expect(share).toHaveBeenCalledWith({
      text: 'Tonight we’re watching Heat.',
      url: 'https://example.test',
    });
    expect(screen.getByRole('button', { name: 'Share film' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy film link' })).toBeNull();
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
      fireEvent.click(screen.getByRole('button', { name: 'Share film' }));
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Share film' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy film link' })).toBeNull();
  });

  it('says so next to Copy link when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')),
      },
    });
    renderCard([pick('Heat')]);
    fireEvent.click(screen.getByRole('button', { name: 'Copy film link' }));
    expect((await screen.findByRole('status')).textContent).toBe("Couldn't copy");
    expect(screen.getByRole('button', { name: 'Copy film link' })).toBeTruthy();
  });

  it('copies the link when sharing fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    allowShare(vi.fn().mockRejectedValue(new DOMException('blocked', 'NotAllowedError')));
    renderCard([pick('Heat')]);
    fireEvent.click(screen.getByRole('button', { name: 'Share film' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('https://example.test');
  });
});

describe('empty day', () => {
  it('shows a full recommendation with its collection', () => {
    const today = todayCalDate();
    renderEmpty({
      selectedDate: today,
      isToday: true,
      picks: [pick('Heat')],
      source: 'Film for the Day collection',
    });
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeTruthy();
    expect(screen.queryByText(/Next:/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
    expect(screen.queryByText(/in 16 days/)).toBeNull();
    expect(screen.queryByText(/coming year/)).toBeNull();
    expect(screen.getByText(/From the Film for the Day collection/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /IMDb/ })).toBeTruthy();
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
    expect(screen.getByText('Browse earlier dates for another pick.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Network/ })).toBeNull();
    expect(screen.queryByText(/coming year/)).toBeNull();
  });

  it('keeps a link to yesterday’s match', () => {
    const today = todayCalDate();
    renderEmpty({
      picks: [nearPick('Godzilla Minus One', -1)],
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

  it('hides the day after even when it is today', () => {
    const today = todayCalDate();
    renderEmpty({
      picks: [nearPick('Heat', 1)],
      selectedDate: addDays(today, -1),
      isToday: false,
    });
    expect(screen.queryByRole('button', { name: /Heat/ })).toBeNull();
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

  it('shows the empty-day heading when no film matches', () => {
    renderEmpty({ selectedDate: todayCalDate(), isToday: true });
    expect(screen.getByRole('heading', { name: 'No match today.' })).toBeTruthy();
  });

  it('keeps the comma with the closest film', () => {
    const near = pick('Godzilla Minus One');
    near.has_exact = false;
    near.reasons = [{ ...reason(), delta: -1 }];
    render(
      <TitleCard
        picks={[near]}
        selectedDate={{ year: 2026, month: 12, day: 2 }}
        isToday={false}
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
