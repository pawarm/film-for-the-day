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

const buildDatasetInBrowser = vi.fn();
vi.mock('../../engine/build', () => ({
  buildDatasetInBrowser: (...args: unknown[]) => buildDatasetInBrowser(...args),
}));

const { ListsPanel, BuildSummaryNote } = await import('../ListsPanel');
const { emptyBuiltinCollection } = await import('../../engine/storage');
type StoredList = import('../../engine/storage').StoredList;

afterEach(() => {
  cleanup();
  clearYourList.mockClear();
  saveYourList.mockClear();
  buildDatasetInBrowser.mockReset();
});

const BACKUP = JSON.stringify({
  meta: { list: 'x', title_count: 1, built_at: '2026-12-03' },
  titles: [{ id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] }],
});

const CSV = 'Const,Title,Year,Title Type\ntt0133093,The Matrix,1999,Movie\n';

const NAMED_LIST: StoredList = {
  name: 'two-films',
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
    meta: { list: 'two-films', title: 'Filmy na zimę', title_count: 1, built_at: '2026-12-03' },
    titles: [{ id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] }],
  },
  updatedAt: '2026-12-03',
};

function renderPanel(
  list: StoredList = { name: 'watchlist', titles: [], dataset: null, updatedAt: '2026-11-28' }
) {
  const props = {
    list,
    history: { seenFilms: {}, watchedDays: {} },
    includeCollection: true,
    onIncludeCollectionChange: vi.fn(),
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
    renderPanel(emptyBuiltinCollection());
    expect(screen.getByText('Add your list')).toBeTruthy();
    expect(screen.queryByText('Your list')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove your list' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /^Name$/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
  });

  it('with a list of yours, says a new one replaces it', () => {
    renderPanel();
    expect(screen.queryByRole('heading', { name: 'Replace your list' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Replace list…' }));
    expect(screen.getByText('Replace your list')).toBeTruthy();
    expect(screen.getByText(/replaces your current list/)).toBeTruthy();
  });

  it('keeps keyboard focus in Your list through remove', async () => {
    const props = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Remove your list' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove your list' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove your list' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(props.onListChanged).toHaveBeenCalled());
    props.rerender(emptyBuiltinCollection());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Add your list' }));
  });

  it('asks before removing, inline, and can keep the list', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Remove your list' }));
    expect(clearYourList).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('button', { name: 'Yes, remove' })).toBeNull();
    expect(clearYourList).not.toHaveBeenCalled();
  });

  it('removes after "Yes, remove", so the sample comes back', async () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Remove your list' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(props.onListChanged).toHaveBeenCalled());
    expect(clearYourList).toHaveBeenCalled();
  });

  it('refuses to build until there is a file or some pasted text', () => {
    renderPanel(emptyBuiltinCollection());
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    expect((screen.getByRole('button', { name: 'Build list' }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(saveYourList).not.toHaveBeenCalled();
  });

  it('keeps a dates.json backup out of the paste box until Restore backup', async () => {
    const props = renderPanel({
      name: 'watchlist',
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
    expect(screen.getByRole('button', { name: 'Restore backup' })).toBeTruthy();
    expect(saveYourList).not.toHaveBeenCalled();
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'watchlist',
        source: { kind: 'dates_json', file: 'dates.json' },
        titles: [expect.objectContaining({ id: 'tt0133093' })],
      }),
      0,
      undefined
    );
    expect(props.onListBuilt).toHaveBeenCalledWith(true);
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file')
    );
    openReplacement();
    expect(pasteField().value).toBe('');
  });

  it('keeps a CSV out of the paste box and builds it only from the button', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    const props = renderPanel(emptyBuiltinCollection());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    expect(pasteField().value).toBe('');
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore backup' })).toBeNull();
    expect(saveYourList).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).toHaveBeenCalledWith(
      'watchlist',
      [expect.objectContaining({ id: 'tt0133093', title: 'The Matrix' })],
      expect.any(Object)
    );
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'watchlist',
        source: { kind: 'imdb_csv', file: 'horror.csv' },
      }),
      0
    );
    expect(props.onListBuilt).toHaveBeenCalledWith(true);
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file')
    );
  });

  it('builds a titles.json file instead of offering to restore it', async () => {
    renderPanel(emptyBuiltinCollection());
    chooseFile(
      'titles.json',
      JSON.stringify({ titles: [{ id: 'tt0133093', title: 'The Matrix' }] })
    );
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('titles.json')
    );
    expect(pasteField().value).toBe('');
    expect(screen.queryByRole('textbox', { name: /^Name$/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    expect(saveYourList).not.toHaveBeenCalled();
  });

  it('uses pasted text instead of a chosen file, and says so', async () => {
    renderPanel(emptyBuiltinCollection());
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
    expect(screen.getByRole('alert').textContent).toBe(
      'No films found. Use an IMDb or Letterboxd export, IMDb links or tt… IDs, or a Film for the Day backup.'
    );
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
      }),
      0,
      undefined
    );
  });

  it('builds pasted links, with no file involved', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    renderPanel(emptyBuiltinCollection());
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
    const props = renderPanel(emptyBuiltinCollection());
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
    renderPanel(emptyBuiltinCollection());
    fireEvent.change(pasteField(), { target: { value: BACKUP } });
    expect(screen.getByRole('button', { name: 'Build list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(saveYourList).toHaveBeenCalled());
    expect(buildDatasetInBrowser).not.toHaveBeenCalled();
    expect(saveYourList).toHaveBeenCalledWith(
      expect.objectContaining({
        source: { kind: 'dates_json', file: 'pasted.json' },
        titles: [expect.objectContaining({ id: 'tt0133093' })],
      }),
      0,
      undefined
    );
    await waitFor(() => expect(pasteField().value).toBe(''));
  });

  it('clears the paste and the chosen file after a save that skipped a line', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    const props = renderPanel(emptyBuiltinCollection());
    chooseFile('horror.csv', CSV, 'text/csv');
    await waitFor(() =>
      expect(document.querySelector('.dropzone-main')?.textContent).toBe('horror.csv')
    );
    fireEvent.change(pasteField(), { target: { value: 'tt0133093\nnonsense line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await waitFor(() => expect(screen.getByText('Added 1 film to your list.')).toBeTruthy());
    expect(screen.getByText('nonsense line')).toBeTruthy();
    expect(screen.getByText('1 line has no IMDb link or ID, so it was left out:')).toBeTruthy();
    expect(pasteField().value).toBe('');
    expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file');
    expect((document.querySelector('input[type="file"]') as HTMLInputElement).value).toBe('');

    const [saved] = saveYourList.mock.calls[0] as unknown as [StoredList];
    props.rerender(saved);
    expect(screen.getByText('Added 1 film to your list.')).toBeTruthy();
    expect(screen.getByText('nonsense line')).toBeTruthy();
    openReplacement();
    expect(pasteField().value).toBe('');
    expect(document.querySelector('.dropzone-main')?.textContent).toBe('Choose a file');
  });

  it('after a save that left something out, closes the form and shows the note under the list', async () => {
    buildDatasetInBrowser.mockResolvedValue(builtDataset());
    const props = renderPanel(emptyBuiltinCollection());
    // Like the app, hand the saved list back before the build finishes.
    props.onListBuilt.mockImplementation(async () => {
      const [saved] = saveYourList.mock.calls[0] as unknown as [StoredList];
      props.rerender(saved);
    });
    fireEvent.change(pasteField(), { target: { value: 'tt0133093\nnonsense line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Build list' }));
    await screen.findByText('Added 1 film to your list.');

    const note = screen.getByText('Added 1 film to your list.').closest('.build-summary');
    expect(document.activeElement).toBe(note);
    expect(note?.closest('#list-import')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Your list' }).closest('section')).toBe(
      note?.closest('section')
    );
    expect(
      screen.getByRole('button', { name: 'Replace list…' }).getAttribute('aria-expanded')
    ).toBe('false');
    expect(screen.queryByRole('heading', { name: 'Replace your list' })).toBeNull();
  });

  it('keeps the pasted text and the chosen file when the build fails', async () => {
    buildDatasetInBrowser.mockRejectedValue(new Error('offline'));
    renderPanel(emptyBuiltinCollection());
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

  it('round-trips an older list without its display name', async () => {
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
      expect(downloadName).toBe('film-for-the-day-backup.json');
      const json = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob as Blob);
      });
      expect(JSON.parse(json).list.meta).toEqual(expect.objectContaining({ list: 'two-films' }));

      expect(JSON.parse(json).list.meta.title).toBeUndefined();
      cleanup();
      renderPanel(emptyBuiltinCollection());
      chooseFile(downloadName, json);
      await waitFor(() =>
        expect(
          screen.getByRole<HTMLButtonElement>('button', { name: 'Restore backup' }).disabled
        ).toBe(false)
      );
      expect(pasteField().value).toBe('');
      expect(document.querySelector('.dropzone-main')?.textContent).toBe(
        'film-for-the-day-backup.json'
      );

      fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));
      await waitFor(() => expect(saveYourList).toHaveBeenCalled());
      expect(saveYourList).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'watchlist',
          source: { kind: 'dates_json', file: 'film-for-the-day-backup.json' },
          dataset: expect.objectContaining({
            meta: expect.objectContaining({ list: 'watchlist' }),
          }),
        }),
        0,
        expect.objectContaining({ seenFilms: {}, watchedDays: {} })
      );
    } finally {
      click.mockRestore();
      if (prevCreate) urlWith.createObjectURL = prevCreate;
      else delete urlWith.createObjectURL;
      if (prevRevoke) urlWith.revokeObjectURL = prevRevoke;
      else delete urlWith.revokeObjectURL;
    }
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
});

describe('BuildSummaryNote', () => {
  it('names what was left out and offers the new list', () => {
    const onShowCard = vi.fn();
    render(
      <BuildSummaryNote
        summary={{
          films: 3,
          unit: 'line',
          dropped: ['garbage line'],
          unmatched: ['Lost Film (1950)'],
        }}
        onShowCard={onShowCard}
      />
    );
    expect(screen.getByText('Added 3 films to your list.')).toBeTruthy();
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
        summary={{ films: 2, unit: 'line', dropped: [], unmatched: [], series: 1 }}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('1 TV series was left out. Only films can be added.')).toBeTruthy();
    rerender(
      <BuildSummaryNote
        summary={{ films: 2, unit: 'line', dropped: [], unmatched: [], series: 3 }}
        onShowCard={() => {}}
      />
    );
    expect(screen.getByText('3 TV series were left out. Only films can be added.')).toBeTruthy();
  });
});
