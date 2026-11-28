// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const clearYourList = vi.fn(async () => {});
const saveYourList = vi.fn(async () => {});
vi.mock('../../engine/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../engine/storage')>()),
  clearYourList,
  saveYourList,
}));

const { ListsPanel, BuildSummaryNote } = await import('../ListsPanel');
const { getBuiltinSampleList } = await import('../../engine/storage');
type StoredList = import('../../engine/storage').StoredList;

afterEach(() => {
  cleanup();
  clearYourList.mockClear();
  saveYourList.mockClear();
});

function renderPanel(
  list: StoredList = { name: 'watchlist', titles: [], dataset: null, updatedAt: '2026-11-28' }
) {
  const props = {
    list,
    homeRegion: 'PL' as const,
    onShowCard: vi.fn(),
    onListBuilt: vi.fn(async () => {}),
    onListChanged: vi.fn(async () => {}),
  };
  render(<ListsPanel {...props} />);
  return props;
}

describe('ListsPanel', () => {
  it('on the sample, offers to add a list and has nothing to remove', () => {
    renderPanel(getBuiltinSampleList());
    expect(screen.getByText('Add your own list')).toBeTruthy();
    expect(screen.queryByText('Your list')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('with a list of yours, says a new one replaces it', () => {
    renderPanel();
    expect(screen.getByText('Replace your list')).toBeTruthy();
    expect(screen.getByText(/takes the place of “watchlist”/)).toBeTruthy();
  });

  it('renames the list you added, and keeps its key', async () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'List name' });
    expect((input as HTMLInputElement).value).toBe('watchlist');
    fireEvent.change(input, { target: { value: 'Friday night' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(props.onListChanged).toHaveBeenCalled());
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'watchlist', title: 'Friday night' })
    );
  });

  it('leaves the list alone when the rename is cancelled', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox', { name: 'List name' })).toBeNull();
    expect(saveYourList).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeTruthy();
  });

  it('asks before removing, inline, and can keep the list', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(clearYourList).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('button', { name: 'Yes, remove' })).toBeNull();
    expect(clearYourList).not.toHaveBeenCalled();
  });

  it('removes after "Yes, remove", so the sample comes back', async () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(props.onListChanged).toHaveBeenCalled());
    expect(clearYourList).toHaveBeenCalled();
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
        onShowCard={onShowCard}
      />
    );
    expect(screen.getByText('Added 3 films to “trial”.')).toBeTruthy();
    expect(screen.getByText('1 line has no IMDb link or ID, so it was left out:')).toBeTruthy();
    expect(screen.getByText('garbage line')).toBeTruthy();
    expect(screen.getByText('Lost Film (1950)')).toBeTruthy();
    expect(screen.getByText(/Check the title and year in your export/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show the card →' }));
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
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('1 TV series was left out. Only films can be added.')).toBeTruthy();
    rerender(
      <BuildSummaryNote
        summary={{ list: 'mixed', films: 2, unit: 'line', dropped: [], unmatched: [], series: 3 }}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('3 TV series were left out. Only films can be added.')).toBeTruthy();
  });
});
