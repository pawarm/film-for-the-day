// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CardSkeleton, TitleCard } from '../TitleCard';
import type { PickResult, ScoredReason } from '../../engine/types';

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

function renderCard(picks: PickResult[]) {
  return render(
    <TitleCard
      picks={picks}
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
  );
}

describe('page title', () => {
  it('names the film on the card', () => {
    renderCard([pick('Heat')]);
    expect(document.title).toBe('Heat — Film for the Day');
  });

  it('follows the film the user brings to the front', () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    renderCard([pick('Heat'), pick('Pulp Fiction')]);
    fireEvent.click(screen.getByRole('button', { name: 'Pulp Fiction' }));
    expect(document.title).toBe('Pulp Fiction — Film for the Day');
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
