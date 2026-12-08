// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import collectionDates from '../../../lists/collection/dates.json';
import { ListView } from '../ListView';
import type { DatesDataset, TitleRecord } from '../../engine/types';
import type { StoredList } from '../../engine/storage';
import type { SuggestionFeedback } from '../../prefs';

afterEach(cleanup);

const sample = collectionDates as unknown as DatesDataset;
const greenMile = sample.titles.find((t) => t.id === 'tt0120689');
if (!greenMile) throw new Error('missing The Green Mile');

const list: StoredList = {
  name: 'watchlist',
  titles: [],
  dataset: null,
  updatedAt: '2026-12-03',
};

function renderList(film: TitleRecord) {
  render(
    <ListView
      tab="titles"
      onTabChange={vi.fn()}
      list={list}
      titles={[film]}
      seenFilms={{}}
      onMarkUnseen={vi.fn()}
      homeRegion="PL"
      onShowCard={vi.fn()}
      includeCollection={true}
      onIncludeCollectionChange={vi.fn()}
      onListBuilt={vi.fn(async () => {})}
      onListChanged={vi.fn(async () => {})}
      onInspect={vi.fn()}
    />
  );
}

describe('Film library', () => {
  it('keeps date counts out of library rows', () => {
    renderList(greenMile);
    expect(screen.getByRole('button', { name: /The Green Mile/ }).textContent).not.toMatch(
      /\d+ dates?/
    );
  });

  it('searches by the full placeholder and clears with a matching control', () => {
    renderList(greenMile);
    const field = screen.getByLabelText('Search films') as HTMLInputElement;
    expect(field.placeholder).toBe('Search by title, local title, director or cast');
    fireEvent.change(field, { target: { value: 'zzz' } });
    expect(screen.getByText(/No films match/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(field.value).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    expect(screen.getByRole('button', { name: /The Green Mile/ })).toBeTruthy();
  });

  it('uses a shorter search placeholder on a narrow screen', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('23rem'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    })) as unknown as typeof window.matchMedia;
    try {
      renderList(greenMile);
      const field = screen.getByLabelText('Search films') as HTMLInputElement;
      expect(field.placeholder).toBe('Title, director or cast');
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('Hidden tab', () => {
  function renderHidden(feedback: Record<string, SuggestionFeedback>) {
    const onRemoveFeedback = vi.fn();
    render(
      <ListView
        tab="hidden"
        onTabChange={vi.fn()}
        list={list}
        titles={[]}
        seenFilms={{}}
        feedback={feedback}
        onRemoveFeedback={onRemoveFeedback}
        onMarkUnseen={vi.fn()}
        homeRegion="PL"
        onShowCard={vi.fn()}
        includeCollection={true}
        onIncludeCollectionChange={vi.fn()}
        onListBuilt={vi.fn(async () => {})}
        onListChanged={vi.fn(async () => {})}
        onInspect={vi.fn()}
      />
    );
    return onRemoveFeedback;
  }

  it('counts hidden films in its tab, leaving liked ones out', () => {
    const onRemoveFeedback = renderHidden({
      tt0120689: { title: 'The Green Mile', choice: 'dismissed' },
      tt0111161: { title: 'The Shawshank Redemption', choice: 'liked' },
    });
    expect(screen.getByRole('tab', { name: 'Hidden (1)' })).toBeTruthy();
    expect(screen.queryByText(/You haven’t hidden any films/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Unhide The Green Mile' }));
    expect(onRemoveFeedback).toHaveBeenCalledWith('tt0120689');
    expect(screen.queryByRole('button', { name: 'Unhide The Shawshank Redemption' })).toBeNull();
  });

  it('says how to hide a film when nothing is hidden', () => {
    renderHidden({});
    expect(screen.getByRole('tab', { name: 'Hidden (0)' })).toBeTruthy();
    expect(screen.getByText(/You haven’t hidden any films/).textContent).toBe(
      'You haven’t hidden any films. Use Hide on a film to keep it out of your picks.'
    );
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('Removing a row keeps keyboard focus in the list', () => {
  function Library({
    tab,
    hidden = {},
    seen = {},
  }: {
    tab: 'hidden' | 'seen';
    hidden?: Record<string, SuggestionFeedback>;
    seen?: Record<string, string>;
  }) {
    const [feedback, setFeedback] = useState(hidden);
    const [seenFilms, setSeenFilms] = useState(seen);
    const without = <T,>(record: Record<string, T>, id: string) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
    return (
      <ListView
        tab={tab}
        onTabChange={vi.fn()}
        list={list}
        titles={[]}
        seenFilms={seenFilms}
        feedback={feedback}
        onRemoveFeedback={(id) => setFeedback((current) => without(current, id))}
        onMarkUnseen={(id) => setSeenFilms((current) => without(current, id))}
        homeRegion="PL"
        onShowCard={vi.fn()}
        includeCollection={true}
        onIncludeCollectionChange={vi.fn()}
        onListBuilt={vi.fn(async () => {})}
        onListChanged={vi.fn(async () => {})}
        onInspect={vi.fn()}
      />
    );
  }

  const hide = (title: string): SuggestionFeedback => ({ title, choice: 'dismissed' });

  it('moves to the next Unhide, then the one before, then the panel', () => {
    render(
      <Library
        tab="hidden"
        hidden={{ a: hide('Alien'), b: hide('Brazil'), c: hide('Casablanca') }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Unhide Brazil' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Unhide Casablanca' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unhide Casablanca' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Unhide Alien' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unhide Alien' }));
    expect(document.activeElement).toBe(screen.getByRole('tabpanel', { name: 'Hidden (0)' }));
  });

  it('moves to the next Remove from Watched, then the panel', () => {
    render(<Library tab="seen" seen={{ a: 'Alien', b: 'Brazil' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alien from Watched' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Remove Brazil from Watched' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove Brazil from Watched' }));
    expect(document.activeElement).toBe(screen.getByRole('tabpanel', { name: 'Watched (0)' }));
  });
});
