// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const deleteStoredList = vi.fn(async () => {});
vi.mock('../../engine/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../engine/storage')>()),
  deleteStoredList,
}));

const { ListsPanel } = await import('../ListsPanel');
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
