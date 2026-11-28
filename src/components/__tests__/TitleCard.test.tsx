// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayNav } from '../DayNav';
import { CardSkeleton, TitleCard } from '../TitleCard';
import type { PickResult, ScoredReason } from '../../engine/types';
import { useFilmOrder } from '../../useFilmOrder';

afterEach(() => {
  cleanup();
  document.title = 'Film for the Day';
});

function reason(): ScoredReason {
  return {
    score: 10,
    delta: 0,
    kind: 'release',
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

function renderCard(picks: PickResult[], showExtras = true) {
  return render(
    <TitleCard
      picks={picks}
      next={null}
      selectedDate={{ year: 2026, month: 11, day: 28 }}
      isToday
      showExtras={showExtras}
      homeRegion="WORLD"
      shareUrl={() => 'https://example.test'}
      onShiftDay={() => {}}
      onJumpTo={() => {}}
      onInspect={() => {}}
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
        shareUrl={() => 'https://example.test'}
        onShiftDay={() => {}}
        onJumpTo={() => {}}
        onInspect={() => {}}
      />
      <DayNav
        showExtras
        onToggleExtras={() => {}}
        onShiftDay={() => {}}
        others={ordered.others}
        onAnother={ordered.nextFilm}
      />
    </>
  );
}

describe('page title', () => {
  it('names the film on the card', () => {
    renderCard([pick('Heat')]);
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('follows the film the user brings to the front', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction')]} />);
    fireEvent.click(screen.getByRole('button', { name: /Another one/ }));
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
  });

  it('rotates through the other films and keeps them off the card', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction'), pick('Fargo')]} />);
    expect(screen.queryByText('Or')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pulp Fiction' })).toBeNull();
    const another = screen.getByRole('button', { name: /Another one/ });
    fireEvent.click(another);
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
    fireEvent.click(screen.getByRole('button', { name: /Another one/ }));
    expect(document.title).toBe('Fargo — Film for the Day');
    fireEvent.click(screen.getByRole('button', { name: /Another one/ }));
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('starts from the film a link named', () => {
    render(<WiredCard picks={[pick('Heat'), pick('Pulp Fiction')]} lead="Pulp Fiction" />);
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
  });

  it('shows All dates, IMDb, and Copy link with the details', () => {
    renderCard([pick('Heat')]);
    expect(screen.getByRole('button', { name: 'All dates' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /IMDb/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('hides those links when details are hidden, and keeps the year', () => {
    renderCard([pick('Heat')], false);
    expect(screen.queryByRole('button', { name: 'All dates' })).toBeNull();
    expect(screen.queryByRole('link', { name: /IMDb/ })).toBeNull();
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
