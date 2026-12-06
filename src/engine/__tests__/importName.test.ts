import { describe, expect, it } from 'vitest';
import { suggestedImportName } from '../adapters';

const film = { id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] };

function backup(meta: Record<string, unknown>): string {
  return JSON.stringify({ meta, titles: [film] });
}

describe('suggestedImportName', () => {
  it('uses the display name stored on a backup, including spaces and Polish letters', () => {
    const raw = backup({ list: 'two-films', title: '  Filmy   na zimę  ', title_count: 1 });
    expect(suggestedImportName('two-films-dates.json', raw)).toBe('Filmy na zimę');
    expect(suggestedImportName('dates.json', raw)).toBe('Filmy na zimę');
  });

  it('strips only the download suffix from an older backup', () => {
    const raw = backup({ list: 'two-films', title_count: 1 });
    expect(suggestedImportName('two-films-dates.json', raw)).toBe('two-films');
    expect(suggestedImportName('Two-Films-dates.JSON', raw)).toBe('two-films');
  });

  it('keeps a list key that itself ends in -dates', () => {
    const raw = backup({ list: 'oscar-dates', title_count: 1 });
    expect(suggestedImportName('oscar-dates-dates.json', raw)).toBe('oscar-dates');
    expect(suggestedImportName('oscar-dates.json', raw)).toBe('oscar-dates');
  });

  it('does not strip -dates when that is not the download suffix', () => {
    const raw = backup({ list: 'watchlist', title_count: 1 });
    expect(suggestedImportName('oscar-dates.json', raw)).toBe('oscar-dates');
    expect(suggestedImportName('sparse-dates.json', backup({ list: 'x', title_count: 1 }))).toBe(
      'sparse-dates'
    );
    expect(suggestedImportName('oscar-dates.csv', 'Name,Year\nThe Matrix,1999\n')).toBe(
      'oscar-dates'
    );
  });

  it('offers nothing for a dates.json or titles.json that has no stored title', () => {
    expect(
      suggestedImportName('dates.json', backup({ list: 'sample', title_count: 1 }))
    ).toBeNull();
    expect(
      suggestedImportName(
        'titles.json',
        JSON.stringify({ titles: [{ id: 'tt0133093', title: 'The Matrix' }] })
      )
    ).toBeNull();
  });

  it('still suggests an ordinary file name', () => {
    expect(suggestedImportName('horror.csv', 'Const,Title\ntt0133093,The Matrix\n')).toBe('horror');
  });
});
