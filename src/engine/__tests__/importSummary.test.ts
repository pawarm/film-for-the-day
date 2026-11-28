import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';

describe('What an import leaves out', () => {
  it('names pasted lines that hold no IMDb link or ID', () => {
    const parsed = parseContent(
      '# my list\ntt0133093\n\nhttps://www.imdb.com/title/tt0110912/\ngarbage line\n  The Matrix  \n'
    );
    expect(parsed.titles.map((t) => t.id)).toEqual(['tt0133093', 'tt0110912']);
    // Blank lines and # comments are fine; the rest is reported, trimmed.
    expect(parsed.dropped).toEqual(['garbage line', 'The Matrix']);
  });

  it('names IMDb CSV rows with no ID by title, or by row number', () => {
    const csv = [
      'Const,Title,Year,Title Type',
      'tt0133093,The Matrix,1999,Movie',
      ',Lost Film,1950,Movie',
      ',,,',
    ].join('\n');
    const parsed = parseContent(csv);
    expect(parsed.kind).toBe('imdb_csv');
    expect(parsed.titles).toHaveLength(1);
    expect(parsed.dropped).toEqual(['Lost Film', 'Row 4']);
  });

  it('names Letterboxd rows with no film name by row number', () => {
    const parsed = parseContent('Name,Year\nThe Matrix,1999\n,2001\nCasablanca,1942\n');
    expect(parsed.titles).toHaveLength(2);
    expect(parsed.dropped).toEqual(['Row 3']);
  });

  it('reports nothing for a clean import', () => {
    expect(parseContent('tt0133093\ntt0034583\n').dropped).toEqual([]);
    expect(parseContent('Name,Year\nThe Matrix,1999\n').dropped).toEqual([]);
  });
});
