import { describe, expect, it } from 'vitest';
import { fallbackList, listFingerprint, resolveLinkedList } from './linkedList';

const ids = (...list: string[]) => list.map((id) => ({ id }));

describe('listFingerprint', () => {
  it('depends on which films, not their order', () => {
    expect(listFingerprint(ids('tt1', 'tt2', 'tt3'))).toBe(listFingerprint(ids('tt3', 'tt1', 'tt2')));
    expect(listFingerprint(ids('tt1', 'tt2'))).not.toBe(listFingerprint(ids('tt1', 'tt3')));
    // Joined ids can't collide by shifting characters between them.
    expect(listFingerprint(ids('tt12', 'tt3'))).not.toBe(listFingerprint(ids('tt1', 'tt23')));
  });

  it('is short and URL-safe', () => {
    expect(listFingerprint(ids('tt0133093', 'tt0034583'))).toMatch(/^[a-z0-9]{1,7}$/);
  });
});

describe('resolveLinkedList', () => {
  const lists = [
    { name: 'sample', fingerprint: 's1' },
    { name: 'watchlist', fingerprint: 'w1' },
    { name: 'horror', fingerprint: 'h1' },
  ];

  it('shows the linked list when this browser has it with the same films', () => {
    expect(resolveLinkedList({ list: 'horror', fingerprint: 'h1' }, lists, 'watchlist')).toEqual({
      name: 'horror',
      missing: null,
    });
  });

  it('trusts the name of a link made before fingerprints', () => {
    expect(resolveLinkedList({ list: 'horror', fingerprint: null }, lists, null)).toEqual({
      name: 'horror',
      missing: null,
    });
  });

  it('falls back to your own list when the linked one is not here', () => {
    expect(resolveLinkedList({ list: 'trial', fingerprint: 'x' }, lists, 'horror')).toEqual({
      name: 'horror',
      missing: 'trial',
    });
  });

  it('treats a same-named list with other films as not here', () => {
    expect(resolveLinkedList({ list: 'watchlist', fingerprint: 'theirs' }, lists, 'horror')).toEqual({
      name: 'horror',
      missing: 'watchlist',
    });
  });

  it('without a list in the link, shows the one you chose', () => {
    expect(resolveLinkedList({ list: null, fingerprint: null }, lists, 'horror')).toEqual({
      name: 'horror',
      missing: null,
    });
  });
});

describe('fallbackList', () => {
  const lists = [
    { name: 'sample', fingerprint: '' },
    { name: 'watchlist', fingerprint: '' },
  ];

  it('prefers your choice, then a watchlist, then the first list', () => {
    expect(fallbackList(lists, 'sample')).toBe('sample');
    expect(fallbackList(lists, 'deleted')).toBe('watchlist');
    expect(fallbackList(lists, null)).toBe('watchlist');
    expect(fallbackList([{ name: 'sample', fingerprint: '' }], null)).toBe('sample');
  });
});
