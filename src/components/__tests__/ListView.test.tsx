// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import collectionDates from '../../../lists/collection/dates.json';
import { ListView } from '../ListView';
import { applyDateEdits, hideDate } from '../../engine/dateEdits';
import { dateSheetRows } from '../../engine/dateSheet';
import type { DatesDataset, TitleRecord } from '../../engine/types';
import type { StoredList } from '../../engine/storage';

afterEach(cleanup);

const on = { year: 2026, month: 12, day: 10 };
const sample = collectionDates as unknown as DatesDataset;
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

  it('keeps hidden dates private too', () => {
    const hidden = hidePremiere(greenMile);
    renderList(hidden);
    expect(screen.getByRole('button', { name: /The Green Mile/ }).textContent).not.toMatch(
      /\d+ dates?/
    );
  });
});
