// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FilmDetailModal } from '../FilmDetailModal';
import type { TitleRecord } from '../../engine/types';

vi.mock('../../../data/film-charts.json', () => ({
  default: {
    TMDB: { name: 'TMDB Top Rated Movies', date: '29 November 2026', ranks: { tt23289160: 47 } },
  },
}));

afterEach(cleanup);

const godzilla: TitleRecord = {
  id: 'tt23289160',
  title: 'Godzilla Minus One',
  year: 2023,
  directors: ['Takashi Yamazaki'],
  cast: ['Sakura Andō'],
  dates: [
    {
      date: '11-01',
      year: 2023,
      kind: 'premiere',
      description: 'World premiere (Tokyo International Film Festival) 1 November 2023',
    },
  ],
};

function renderSheet(film: TitleRecord = godzilla) {
  render(<FilmDetailModal film={film} homeRegion="PL" onClose={vi.fn()} />);
}

describe('FilmDetailModal', () => {
  it('explains the rank separately from the TMDB link and dismisses it before the sheet', () => {
    const onClose = vi.fn();
    const tmdb = 'https://www.themoviedb.org/movie/940721';
    render(
      <FilmDetailModal film={{ ...godzilla, links: { tmdb } }} homeRegion="PL" onClose={onClose} />
    );
    expect(screen.getByRole('link', { name: 'TMDB' }).getAttribute('href')).toBe(tmdb);
    const rank = screen.getByText('#47');
    // jsdom has no PointerEvent constructor.
    const mouse = (type: string) =>
      Object.assign(new Event(type, { bubbles: true }), { pointerType: 'mouse' });
    fireEvent(rank, mouse('pointerover'));
    expect(screen.getByText(/#47 in TMDB Top Rated Movies/)).toBeTruthy();
    fireEvent(rank, mouse('pointerout'));
    expect(screen.queryByText(/#47 in TMDB Top Rated Movies/)).toBeNull();
    fireEvent.click(rank);
    fireEvent.keyDown(rank, { key: 'Escape' });
    expect(screen.queryByText(/#47 in TMDB Top Rated Movies/)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(rank, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('uses the imported plot when there is no collection premise', () => {
    renderSheet({ id: 'tt0000000', title: 'Imported film', plot: 'A new beginning.', dates: [] });
    expect(screen.getByText('A new beginning.')).toBeTruthy();
  });

  it('lists a repeated director once', () => {
    renderSheet({
      ...godzilla,
      directors: ['Kevin Costner', 'Kevin Costner'],
      writers: ['Michael Blake'],
    });
    expect(screen.getByText('Director')).toBeTruthy();
    expect(screen.queryByText('Directors')).toBeNull();
    expect(screen.getByText('Kevin Costner')).toBeTruthy();
    expect(screen.getByText('Writer')).toBeTruthy();
    expect(screen.getByText('Michael Blake')).toBeTruthy();
  });

  it('includes the premiere year in the trailer search when the film year is missing', () => {
    renderSheet({ ...godzilla, year: null });
    const trailer = screen.getByRole('link', { name: 'Find trailer on YouTube' });
    expect(new URL(trailer.getAttribute('href')!).searchParams.get('search_query')).toBe(
      'Godzilla Minus One 2023 official trailer'
    );
  });

  it('keeps recommendation dates out of the film details', () => {
    renderSheet();
    const dialog = within(screen.getByRole('dialog', { name: 'Godzilla Minus One 2023' }));
    expect(dialog.getByText('Takashi Yamazaki')).toBeTruthy();
    expect(dialog.getByRole('link', { name: /IMDb/ })).toBeTruthy();
    expect(dialog.queryByRole('heading', { name: /Dates/ })).toBeNull();
    expect(dialog.queryByText(/Tokyo International Film Festival/)).toBeNull();
  });
});
