import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { makeBackup } from '../backup';
import { buildOneRecord } from '../build';
import { formatRuntime } from '../runtime';

const id = 'tt0120689';

describe('Film running time', () => {
  it.each([
    [35, '35s'],
    [45 * 60, '45m'],
    [60 * 60, '1h'],
    [189 * 60, '3h 9m'],
    [null, null],
    [0, null],
    [-1, null],
    [Infinity, null],
  ])('formats %s seconds as %s', (seconds, label) => {
    expect(formatRuntime(seconds)).toBe(label);
  });

  it('keeps the IMDb runtime through a backup restore and rebuild', () => {
    const csv = `Const,Title,Runtime (mins)\n${id},The Green Mile,189\n`;
    const [imported] = parseContent(csv).titles;
    const film = buildOneRecord({ ...imported, id });
    const backup = makeBackup(
      { meta: { list: 'watchlist', title_count: 1 }, titles: [film] },
      { seenFilms: {}, watchedDays: {} }
    );
    const restored = parseContent(JSON.stringify(backup));

    expect(restored.prebuiltDataset?.titles[0].runtime_seconds).toBe(11_340);
    expect(buildOneRecord({ ...restored.titles[0], id }).runtime_seconds).toBe(11_340);
  });

  it('copies a runtime from a titles JSON import and skips invalid values', () => {
    const parse = (runtime_seconds: unknown) =>
      parseContent(JSON.stringify([{ id, title: 'The Green Mile', runtime_seconds }])).titles[0];

    expect(buildOneRecord({ ...parse(11_340), id }).runtime_seconds).toBe(11_340);
    expect(buildOneRecord({ ...parse('unknown'), id })).not.toHaveProperty('runtime_seconds');
    expect(buildOneRecord({ ...parse(undefined), id })).not.toHaveProperty('runtime_seconds');
  });
});
