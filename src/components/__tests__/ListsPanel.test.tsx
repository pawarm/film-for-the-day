// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const clearYourList = vi.fn(async () => {});
const saveYourList = vi.fn(async () => {});
const loadDateEdits = vi.fn(async () => ({}));
vi.mock('../../engine/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../engine/storage')>()),
  clearYourList,
  saveYourList,
  loadDateEdits,
}));

const buildDatasetInBrowser = vi.fn();
vi.mock('../../engine/build', () => ({
  buildDatasetInBrowser: (...args: unknown[]) => buildDatasetInBrowser(...args),
}));

const { ListsPanel, BuildSummaryNote } = await import('../ListsPanel');
const { emptyBuiltinSample } = await import('../../engine/storage');
type StoredList = import('../../engine/storage').StoredList;

afterEach(() => {
  cleanup();
  clearYourList.mockClear();
  saveYourList.mockClear();
  loadDateEdits.mockClear();
  buildDatasetInBrowser.mockReset();
});

const BACKUP = JSON.stringify({
  meta: { list: 'x', title_count: 1, built_at: '2026-12-03' },
  titles: [{ id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] }],
});

const CSV = 'Const,Title,Year,Title Type\ntt0133093,The Matrix,1999,Movie\n';

function backupFile(meta: Record<string, unknown>): string {
  return JSON.stringify({
    meta,
    titles: [{ id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] }],
  });
}

const NAMED_LIST: StoredList = {
  name: 'two-films',
  title: 'Filmy na zimę',
  titles: [
    {
      position: 1,
      id: 'tt0133093',
      title: 'The Matrix',
      original_title: 'The Matrix',
      type: 'movie',
      year: 1999,
      imdb_rating: null,
      genres: [],
      directors: [],
      cast: [],
      source: 'dates_json',
    },
  ],
  dataset: {
    meta: { list: 'two-films', title_count: 1, built_at: '2026-12-03' },
    titles: [{ id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] }],
  },
  updatedAt: '2026-12-03',
};

function renderPanel(
  list: StoredList = { name: 'watchlist', titles: [], dataset: null, updatedAt: '2026-11-28' }
) {
  const props = {
    list,
    includeSample: true,
    onIncludeSampleChange: vi.fn(),
    homeRegion: 'PL' as const,
    onShowCard: vi.fn(),
    onListBuilt: vi.fn(async () => {}),
    onListChanged: vi.fn(async () => {}),
  };
  const view = render(<ListsPanel {...props} />);
  return {
    ...props,
    rerender(next: StoredList) {
      view.rerender(<ListsPanel {...props} list={next} />);
    },
  };
}

function nameField(): HTMLInputElement {
  return screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
}

function pasteField(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: /Or paste IMDb/ }) as HTMLTextAreaElement;
}

function openReplacement() {
  fireEvent.click(screen.getByRole('button', { name: 'Replace list…' }));
}

function chooseFile(name: string, contents: string, type = 'application/json') {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File([contents], name, { type });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  fireEvent.change(input);
}

function builtDataset() {
  return {
    dataset: {
      meta: { list: 'horror', title_count: 1 },
      titles: [{ id: 'tt0133093', title: 'The Matrix', dates: [] }],
    },
    resolvedTitles: [
      {
        position: 1,
        id: 'tt0133093',
        title: 'The Matrix',
        original_title: 'The Matrix',
        type: 'movie',
        year: 1999,
        imdb_rating: null,
        genres: [],
        directors: [],
        cast: [],
        source: 'imdb_csv',
      },
    ],
  };
}

describe('ListsPanel', () => {
  it('on the sample, offers to add a list and has nothing to remove', () => {
    renderPanel(emptyBuiltinSample());
    expect(screen.getByText('Add your list')).toBeTruthy();
    expect(screen.queryByText('Your list')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(nameField().value).toBe('Watchlist');
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
  });

  it('with a list of yours, says a new one replaces it', () => {
    renderPanel();
    expect(screen.queryByRole('heading', { name: 'Replace your list' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Replace list…' }));
    expect(screen.getByText('Replace your list')).toBeTruthy();
    expect(screen.getByText(/takes the place of “Watchlist”/)).toBeTruthy();
  });

  it('renames the list you added, and keeps its key', async () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'List name' });
    expect((input as HTMLInputElement).value).toBe('Watchlist');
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
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }));
  });

  it('keeps Save and Cancel in one group under the name field', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'List name' });
    const actions = input.closest('form')?.querySelector('.rename-actions');
    expect(actions).toBeTruthy();
    expect(input.nextElementSibling).toBe(actions);
    expect(actions?.contains(screen.getByRole('button', { name: 'Save' }))).toBe(true);
    expect(actions?.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(true);
  });

  it('keeps keyboard focus in Your list through rename and remove', async () => {
    const props = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'List name' });
    fireEvent.change(input, { target: { value: 'Friday night' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }));

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'List name' }), {
      target: { value: 'Saturday night' },
    });
    fireEvent.submit(screen.getByRole('textbox', { name: 'List name' }).closest('form')!);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }));

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'List name' }), { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(props.onListChanged).toHaveBeenCalled());
    props.rerender(emptyBuiltinSample());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Add your list' }));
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

  it('starts a replacement from the name on the list', () => {
    renderPanel({
      name: 'watchlist',
      title: 'Friday night',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    expect(nameField().value).toBe('Friday night');
    cleanup();
    renderPanel({
      name: 'sparse-dates',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    expect(nameField().value).toBe('sparse-dates');
  });

  it('follows the list name when it loads, and keeps a name the person typed', () => {
    const props = renderPanel(emptyBuiltinSample());
    expect(nameField().value).toBe('Watchlist');
    props.rerender({
      name: 'watchlist',
      title: 'Friday night',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    expect(nameField().value).toBe('Friday night');
    fireEvent.change(nameField(), { target: { value: 'custom' } });
    props.rerender({
      name: 'sparse-dates',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    expect(nameField().value).toBe('custom');
  });

  it('refuses to build until there is a file or some pasted text', () => {
    renderPanel(emptyBuiltinSample());
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    expect((screen.getByRole('button', { name: 'Build list' }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(saveYourList).not.toHaveBeenCalled();
  });

  it('keeps a dates.json backup out of the paste box until Restore backup', async () => {
    const props = renderPanel({
      name: 'watchlist',
      title: 'Friday night',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    chooseFile('dates.json', BACKUP);
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('dates.json')
    );
    expect(pasteField().value).toBe('');
    expect(nameField().value).toBe('Friday night');
    expect(screen.getByRole('button', { name: 'Restore backup' })).toBeTruthy();
    expect(saveYourList).not.toHaveBeenCalled();
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'friday-night',
        title: 'Friday night',
        source: { kind: 'dates_json', file: 'dates.json' },
        titles: [expect.objectContaining({ id: 'tt0133093' })],
      })
    );
    expect(props.onListBuilt).toHaveBeenCalledWith(true);
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file')
    );
    openReplacement();
    expect(pasteField().value).toBe('');
  });

  it('takes the list name after a dates.json backup if the list arrives later', async () => {
    const props = renderPanel(emptyBuiltinSample());
    chooseFile('dates.json', BACKUP);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Restore backup' })).toBeTruthy()
    );
    expect(nameField().value).toBe('Watchlist');
    expect(pasteField().value).toBe('');
    props.rerender({
      name: 'watchlist',
      title: 'sparse-dates',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    expect(nameField().value).toBe('sparse-dates');
  });

  it('keeps a CSV out of the paste box and builds it only from the button', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    const props = renderPanel(emptyBuiltinSample());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    expect(pasteField().value).toBe('');
    expect(nameField().value).toBe('horror');
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore backup' })).toBeNull();
    expect(saveYourList).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).toHaveBeenCalledWith(
      'horror',
      [expect.objectContaining({ id: 'tt0133093', title: 'The Matrix' })],
      expect.any(Object)
    );
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'horror',
        source: { kind: 'imdb_csv', file: 'horror.csv' },
      }),
      0
    );
    expect(props.onListBuilt).toHaveBeenCalledWith(true);
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file')
    );
  });

  it('keeps a name taken from the file when the list arrives afterwards', async () => {
    const props = renderPanel(emptyBuiltinSample());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() => expect(nameField().value).toBe('horror'));
    props.rerender({
      name: 'watchlist',
      title: 'Friday night',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    expect(nameField().value).toBe('horror');
  });

  it('does not take a list name from titles.json, and still says Build list', async () => {
    renderPanel(emptyBuiltinSample());
    chooseFile(
      'titles.json',
      JSON.stringify({ titles: [{ id: 'tt0133093', title: 'The Matrix' }] })
    );
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('titles.json')
    );
    expect(pasteField().value).toBe('');
    expect(nameField().value).toBe('Watchlist');
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    expect(saveYourList).not.toHaveBeenCalled();
  });

  it('uses pasted text instead of a chosen file, and says so', async () => {
    renderPanel(emptyBuiltinSample());
    chooseFile('dates.json', BACKUP);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Restore backup' })).toBeTruthy()
    );

    fireEvent.change(pasteField(), { target: { value: '   \n' } });
    expect(screen.getByRole('button', { name: 'Restore backup' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.change(pasteField(), { target: { value: 'not a film' } });
    expect(pasteField().value).toBe('not a film');
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(
      'The pasted text will be used. Clear it to use dates.json.'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toMatch(/No films found/);
    expect(saveYourList).not.toHaveBeenCalled();
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();
    expect(pasteField().value).toBe('not a film');
    expect(document.querySelector('.dropzone-main')?.textContent).toBe('dates.json');

    fireEvent.change(pasteField(), { target: { value: '' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        source: { kind: 'dates_json', file: 'dates.json' },
        titles: [expect.objectContaining({ id: 'tt0133093' })],
      })
    );
  });

  it('builds pasted links, with no file involved', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    renderPanel(emptyBuiltinSample());
    fireEvent.change(pasteField(), { target: { value: 'tt0133093' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(buildDatasetInBrowser).toHaveBeenCalled());
    expect(buildDatasetInBrowser.mock.calls[0][1]).toEqual([
      expect.objectContaining({ id: 'tt0133093' }),
    ]);
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: 'text_ids', file: 'browser-import' } }),
      0
    );
    await waitFor(() => expect(pasteField().value).toBe(''));
  });

  it('does not save a stopped import even if the build returns a result', async () => {
    let finishBuild!: (result: ReturnType<typeof builtDataset>) => void;
    buildDatasetInBrowser.mockReturnValue(
      new Promise((resolve) => {
        finishBuild = resolve;
      })
    );
    const props = renderPanel(emptyBuiltinSample());
    fireEvent.change(pasteField(), { target: { value: 'tt0133093' } });
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(buildDatasetInBrowser).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    finishBuild(builtDataset());
    await screen.findByText('Stopped. Nothing was saved.');
    expect(saveYourList).not.toHaveBeenCalled();
    expect(props.onListBuilt).not.toHaveBeenCalled();
    expect(pasteField().value).toBe('tt0133093');
  });

  it('restores a backup pasted into the box, and still says Build list', async () => {
    renderPanel(emptyBuiltinSample());
    fireEvent.change(pasteField(), { target: { value: BACKUP } });
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        source: { kind: 'dates_json', file: 'pasted.json' },
        titles: [expect.objectContaining({ id: 'tt0133093' })],
      })
    );
    await waitFor(() => expect(pasteField().value).toBe(''));
  });

  it('clears the paste and the chosen file after a save that skipped a line', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    const props = renderPanel(emptyBuiltinSample());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    fireEvent.change(pasteField(), { target: { value: 'tt0133093\nnonsense line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(screen.getByText('Added 1 film to “horror”.')).toBeTruthy());
    expect(screen.getByText('nonsense line')).toBeTruthy();
    expect(screen.getByText('1 line has no IMDb link or ID, so it was left out:')).toBeTruthy();
    expect(pasteField().value).toBe('');
    expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file');
    expect((document.querySelector('input[type="file"]') as HTMLInputElement).value).toBe('');

    const [saved] = saveYourList.mock.calls[0] as unknown as [StoredList];
    props.rerender(saved);
    expect(screen.getByRole('heading', { name: 'Replace your list' })).toBeTruthy();
    expect(screen.getByText('Added 1 film to “horror”.')).toBeTruthy();
    expect(screen.getByText('nonsense line')).toBeTruthy();
    expect(pasteField().value).toBe('');
    expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file');
  });

  it('keeps the pasted text and the chosen file when the build fails', async () => {
    buildDatasetInBrowser.mockRejectedValue(new Error('offline'));
    renderPanel(emptyBuiltinSample());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    fireEvent.change(pasteField(), { target: { value: 'tt0133093\nnonsense line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/Couldn’t save the list/)
    );
    expect(saveYourList).not.toHaveBeenCalled();
    expect(pasteField().value).toBe('tt0133093\nnonsense line');
    expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv');
    expect(screen.queryByText(/Added /)).toBeNull();
  });

  it('keeps a name the person typed when a file is chosen afterwards', async () => {
    renderPanel(emptyBuiltinSample());
    fireEvent.change(nameField(), { target: { value: 'Moja lista' } });
    chooseFile('sparse-dates.json', BACKUP);
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('sparse-dates.json')
    );
    expect(pasteField().value).toBe('');
    expect(nameField().value).toBe('Moja lista');

    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    expect(nameField().value).toBe('Moja lista');
  });

  it('keeps the default name when the person types it again', async () => {
    renderPanel(emptyBuiltinSample());
    fireEvent.change(nameField(), { target: { value: 'watch' } });
    fireEvent.change(nameField(), { target: { value: 'watchlist' } });
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    expect(nameField().value).toBe('watchlist');
  });

  it('suggests the file name when Name is still the default', async () => {
    renderPanel(emptyBuiltinSample());
    expect(nameField().value).toBe('Watchlist');
    chooseFile('sparse-dates.json', BACKUP);
    await waitFor(() => expect(nameField().value).toBe('sparse-dates'));
    expect(pasteField().value).toBe('');
  });

  it('replaces a name that came from an earlier file', async () => {
    renderPanel(emptyBuiltinSample());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() => expect(nameField().value).toBe('horror'));
    chooseFile('sparse-dates.json', BACKUP);
    await waitFor(() => expect(nameField().value).toBe('sparse-dates'));
  });

  it('fills Name from a file after the person clears it', async () => {
    renderPanel(emptyBuiltinSample());
    fireEvent.change(nameField(), { target: { value: 'Moja lista' } });
    fireEvent.change(nameField(), { target: { value: '   ' } });
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() => expect(nameField().value).toBe('horror'));
  });

  it('lets a file rename a replacement while the name is still the one on the list', async () => {
    renderPanel({
      name: 'watchlist',
      title: 'Friday night',
      titles: [],
      dataset: null,
      updatedAt: '2026-12-03',
    });
    openReplacement();
    expect(nameField().value).toBe('Friday night');
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() => expect(nameField().value).toBe('horror'));
  });

  it('keeps a typed name when the chosen backup carries a display name', async () => {
    renderPanel(emptyBuiltinSample());
    fireEvent.change(nameField(), { target: { value: 'Moja lista' } });
    chooseFile(
      'two-films-dates.json',
      backupFile({ list: 'two-films', title: 'Filmy na zimę', title_count: 1 })
    );
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('two-films-dates.json')
    );
    expect(nameField().value).toBe('Moja lista');
  });

  it('downloads a backup and restores the display name, including spaces and Polish letters', async () => {
    let blob: Blob | null = null;
    let downloadName = '';
    const urlWith = URL as unknown as {
      createObjectURL?: (value: Blob) => string;
      revokeObjectURL?: (value: string) => void;
    };
    const prevCreate = urlWith.createObjectURL;
    const prevRevoke = urlWith.revokeObjectURL;
    urlWith.createObjectURL = (value: Blob) => {
      blob = value;
      return 'blob:backup';
    };
    urlWith.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      downloadName = this.download;
    });
    try {
      renderPanel(NAMED_LIST);
      fireEvent.click(screen.getByRole('button', { name: 'Download backup' }));
      await waitFor(() => expect(blob).not.toBeNull());
      expect(downloadName).toBe('two-films-dates.json');
      const json = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob as Blob);
      });
      expect(JSON.parse(json).meta).toEqual(
        expect.objectContaining({ list: 'two-films', title: 'Filmy na zimę' })
      );

      cleanup();
      renderPanel(emptyBuiltinSample());
      chooseFile(downloadName, json);
      await waitFor(() => expect(nameField().value).toBe('Filmy na zimę'));
      expect(pasteField().value).toBe('');
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('two-films-dates.json');

      fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));
      await waitFor(() => expect(saveYourList).toHaveBeenCalled());
      expect(saveYourList).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'filmy-na-zim-',
          title: 'Filmy na zimę',
          source: { kind: 'dates_json', file: 'two-films-dates.json' },
          dataset: expect.objectContaining({
            meta: expect.objectContaining({ list: 'filmy-na-zim-', title: 'Filmy na zimę' }),
          }),
        })
      );
    } finally {
      click.mockRestore();
      if (prevCreate) urlWith.createObjectURL = prevCreate;
      else delete urlWith.createObjectURL;
      if (prevRevoke) urlWith.revokeObjectURL = prevRevoke;
      else delete urlWith.revokeObjectURL;
    }
  });

  it('names an older backup from its key, not the download suffix', async () => {
    renderPanel(emptyBuiltinSample());
    chooseFile('two-films-dates.json', backupFile({ list: 'two-films', title_count: 1 }));
    await waitFor(() => expect(nameField().value).toBe('two-films'));
    fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'two-films',
        source: { kind: 'dates_json', file: 'two-films-dates.json' },
      })
    );
    const [saved] = saveYourList.mock.calls[0] as unknown as [StoredList];
    expect(saved.title).toBeUndefined();
    expect(saved.dataset?.meta.title).toBeUndefined();
  });

  it('hides coverage facts whose count is zero', () => {
    renderPanel({
      name: 'horror',
      titles: [],
      updatedAt: '2026-11-28',
      dataset: {
        meta: {
          list: 'horror',
          title_count: 1,
          coverage: {
            titles: 1,
            with_any_date: 1,
            with_release_day: 2,
            with_person_day: 0,
            with_story_or_event: 0,
          },
        },
        titles: [
          {
            id: 'tt1',
            title: 'A',
            dates: [{ date: '01-01', year: 2000, kind: 'release_pl', country: 'PL' }],
          },
        ],
      },
    });
    const facts = document.querySelector('.list-row-facts')?.textContent ?? '';
    expect(facts).toContain('2 with a premiere date');
    expect(facts).toContain('1 with a premiere in Poland');
    expect(facts).not.toMatch(/\b0\b/);
    expect(facts).not.toContain('cast or crew');
    expect(facts).not.toContain('story or holiday');
  });

  it('omits the summary when every coverage count is zero', () => {
    renderPanel({
      name: 'horror',
      titles: [],
      updatedAt: '2026-11-28',
      dataset: {
        meta: {
          list: 'horror',
          title_count: 0,
          coverage: {
            titles: 0,
            with_any_date: 0,
            with_release_day: 0,
            with_person_day: 0,
            with_story_or_event: 0,
          },
        },
        titles: [],
      },
    });
    expect(document.querySelector('.list-row-facts')).toBeNull();
  });

  it('saves the suggested name as Watchlist and keeps the watchlist key', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    renderPanel(emptyBuiltinSample());
    expect(nameField().value).toBe('Watchlist');
    fireEvent.change(pasteField(), { target: { value: 'tt0133093' } });
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).toHaveBeenCalledWith(
      'watchlist',
      [expect.objectContaining({ id: 'tt0133093' })],
      expect.any(Object)
    );
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'watchlist', title: 'Watchlist' }),
      0
    );
  });

  it('does not shorten a list whose name already ends in -dates', async () => {
    renderPanel(emptyBuiltinSample());
    chooseFile('oscar-dates-dates.json', backupFile({ list: 'oscar-dates', title_count: 1 }));
    await waitFor(() => expect(nameField().value).toBe('oscar-dates'));
    cleanup();
    renderPanel(emptyBuiltinSample());
    chooseFile('oscar-dates.json', backupFile({ list: 'watchlist', title_count: 1 }));
    await waitFor(() => expect(nameField().value).toBe('oscar-dates'));
    cleanup();
    renderPanel(emptyBuiltinSample());
    chooseFile('oscar-dates.csv', CSV, 'text/csv');
    await waitFor(() => expect(nameField().value).toBe('oscar-dates'));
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
