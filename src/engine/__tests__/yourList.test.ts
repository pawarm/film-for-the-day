import { describe, expect, it } from 'vitest';
import { pickYourList, withListTitle, type StoredList } from '../storage';

const list = (name: string, updatedAt: string): StoredList => ({
  name,
  titles: [],
  dataset: null,
  updatedAt,
});

describe('pickYourList', () => {
  it('is null with nothing stored, or only an old copy of the sample', () => {
    expect(pickYourList([], null)).toBeNull();
    expect(pickYourList([list('sample', '2026-11-01')], 'sample')).toBeNull();
  });

  it('keeps the one last in use from before one list per browser', () => {
    const stored = [list('watchlist', '2026-11-01'), list('horror', '2026-10-01')];
    expect(pickYourList(stored, 'horror')?.name).toBe('horror');
  });

  it('renames what is shown and leaves the key, so links still match', () => {
    const yours = list('watchlist', '2026-11-01');
    const named = withListTitle(yours, '  Friday   night  ');
    expect(named.name).toBe('watchlist');
    expect(named.title).toBe('Friday night');
    expect(named.updatedAt).toBe(yours.updatedAt);
    expect(withListTitle(named, 'watchlist').title).toBeUndefined();
    expect(withListTitle(named, '   ').title).toBe('Friday night');
  });

  it('otherwise keeps the latest built', () => {
    const stored = [list('watchlist', '2026-10-01'), list('horror', '2026-11-01')];
    expect(pickYourList(stored, null)?.name).toBe('horror');
    expect(pickYourList(stored, 'gone')?.name).toBe('horror');
  });
});
