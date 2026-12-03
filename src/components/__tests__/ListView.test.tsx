// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import sampleDates from '../../../lists/sample/dates.json';
import { ListView } from '../ListView';
import { FilmDetailModal } from '../FilmDetailModal';
import { applyDateEdits, hideDate } from '../../engine/dateEdits';
import { dateSheetRows } from '../../engine/dateSheet';
import type { DatesDataset, TitleRecord } from '../../engine/types';
import type { StoredList } from '../../engine/storage';

afterEach(cleanup);

const on = { year: 2026, month: 12, day: 10 };
const sample = sampleDates as unknown as DatesDataset;
const greenMile = sample.titles.find((t) => t.id === 'tt0120689');
if (!greenMile) throw new Error('missing The Green Mile');

const list: StoredList = {
  name: 'watchlist',
  titles: [],
  dataset: null,
  updatedAt: '2026-12-03',
};

function hidePremiere(film: TitleRecord): TitleRecord {
  const premiere = dateSheetRows(film, on, 'PL').find((row) =>
    row.items.some((item) => item.kind === 'premiere')
  );
  if (!premiere) throw new Error('missing premiere row');
  const edits = premiere.items.reduce((acc, item) => hideDate(acc, film.id, item), {});
  return applyDateEdits([film], edits)[0];
}

function renderList(film: TitleRecord) {
  render(
    <ListView
      list={list}
      titles={[film]}
      homeRegion="PL"
      onShowCard={vi.fn()}
      onListBuilt={vi.fn(async () => {})}
      onListChanged={vi.fn(async () => {})}
      onInspect={vi.fn()}
      onScreen={on}
      today={on}
      onJumpTo={vi.fn()}
    />
  );
}

function renderSheet(film: TitleRecord) {
  render(
    <FilmDetailModal
      film={film}
      homeRegion="PL"
      defaultIso="2026-12-10"
      today={on}
      onClose={vi.fn()}
      onJumpTo={vi.fn()}
      onHideDate={vi.fn()}
      onShowDate={vi.fn()}
    />
  );
}

describe('The Green Mile date count', () => {
  it('shows 6 dates on the list and on the sheet', () => {
    renderList(greenMile);
    expect(screen.getByRole('button', { name: /The Green Mile/ }).textContent).toContain('6 dates');
    cleanup();
    renderSheet(greenMile);
    expect(screen.getByRole('heading', { name: /Dates/ }).textContent).toContain('6');
    expect(screen.getByRole('heading', { name: /Dates/ }).textContent).not.toContain('hidden');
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

  it('shows 5 dates in both places after the premiere row is hidden', () => {
    const hidden = hidePremiere(greenMile);
    renderList(hidden);
    expect(screen.getByRole('button', { name: /The Green Mile/ }).textContent).toContain('5 dates');
    cleanup();
    renderSheet(hidden);
    expect(screen.getByRole('heading', { name: /Dates/ }).textContent).toContain('5');
    expect(screen.getByRole('heading', { name: /Dates/ }).textContent).toContain('1 hidden');
  });
});
