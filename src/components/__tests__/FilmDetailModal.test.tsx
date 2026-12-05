// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { FilmDetailModal } from '../FilmDetailModal';
import type { TitleRecord } from '../../engine/types';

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

  it('keeps recommendation dates out of the film details', () => {
    renderSheet();
    const dialog = within(screen.getByRole('dialog', { name: 'Godzilla Minus One 2023' }));
    expect(dialog.getByText('Takashi Yamazaki')).toBeTruthy();
    expect(dialog.getByRole('link', { name: /IMDb/ })).toBeTruthy();
    expect(dialog.queryByRole('heading', { name: /Dates/ })).toBeNull();
    expect(dialog.queryByText(/Tokyo International Film Festival/)).toBeNull();
  });
});
