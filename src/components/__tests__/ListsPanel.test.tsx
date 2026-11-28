// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const deleteStoredList = vi.fn(async () => {});
vi.mock('../../engine/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../engine/storage')>()),
  deleteStoredList,
}));

const { ListsPanel, BuildSummaryNote } = await import('../ListsPanel');
const { getBuiltinSampleList } = await import('../../engine/storage');

afterEach(() => {
  cleanup();
  deleteStoredList.mockClear();
});

function renderPanel() {
  const mine = { name: 'watchlist', titles: [], dataset: null, updatedAt: '2026-11-28' };
  const props = {
    lists: [getBuiltinSampleList(), mine],
    activeListName: 'watchlist',
    homeRegion: 'PL' as const,
    onSelectList: vi.fn(),
    onListsChanged: vi.fn(async () => {}),
  };
  render(<ListsPanel {...props} />);
  return props;
}

describe('ListsPanel', () => {
  it('shows the bundled list as "Sample list"', () => {
    renderPanel();
    expect(screen.getByText('Sample list')).toBeTruthy();
  });

  it('asks before deleting, inline, and can keep the list', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(deleteStoredList).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('button', { name: 'Yes, delete' })).toBeNull();
    expect(deleteStoredList).not.toHaveBeenCalled();
  });

  it('deletes after "Yes, delete" and falls back to the sample', async () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(props.onSelectList).toHaveBeenCalledWith('sample'));
    expect(deleteStoredList).toHaveBeenCalledWith('watchlist');
  });
});

describe('BuildSummaryNote', () => {
  it('names what was left out and offers the new list', () => {
    const onShowCard = vi.fn();
    render(
      <BuildSummaryNote
        summary={{
          list: 'trial',
          films: 3,
          unit: 'line',
          dropped: ['garbage line'],
          unmatched: ['Lost Film (1950)'],
        }}
        hasTmdbKey={false}
        onShowCard={onShowCard}
      />
    );
    expect(screen.getByText('Added 3 films to “trial”.')).toBeTruthy();
    expect(screen.getByText('1 line has no IMDb link or ID, so it was left out:')).toBeTruthy();
    expect(screen.getByText('garbage line')).toBeTruthy();
    expect(screen.getByText('Lost Film (1950)')).toBeTruthy();
    expect(screen.getByText(/TMDB key under Settings/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use this list →' }));
    expect(onShowCard).toHaveBeenCalled();
  });

  it('shortens a long list of left-out rows', () => {
    render(
      <BuildSummaryNote
        summary={{
          list: 'big',
          films: 10,
          unit: 'row',
          dropped: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
          unmatched: [],
        }}
        hasTmdbKey={false}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('7 rows have no IMDb ID, so they were left out:')).toBeTruthy();
    expect(screen.queryByText('F')).toBeNull();
    expect(screen.getByText('and 2 more')).toBeTruthy();
  });

  it('says how many TV series were left out', () => {
    const { rerender } = render(
      <BuildSummaryNote
        summary={{ list: 'mixed', films: 2, unit: 'line', dropped: [], unmatched: [], series: 1 }}
        hasTmdbKey={false}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('1 TV series was left out. Only films can be added.')).toBeTruthy();
    rerender(
      <BuildSummaryNote
        summary={{ list: 'mixed', films: 2, unit: 'line', dropped: [], unmatched: [], series: 3 }}
        hasTmdbKey={false}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('3 TV series were left out. Only films can be added.')).toBeTruthy();
  });
});
