import { describe, expect, it } from 'vitest';
import { listFingerprint, missingLinkedList } from './linkedList';

const ids = (...list: string[]) => list.map((id) => ({ id }));

describe('listFingerprint', () => {
  it('depends on which films, not their order', () => {
    expect(listFingerprint(ids('tt1', 'tt2', 'tt3'))).toBe(
      listFingerprint(ids('tt3', 'tt1', 'tt2'))
    );
    expect(listFingerprint(ids('tt1', 'tt2'))).not.toBe(listFingerprint(ids('tt1', 'tt3')));
    // Joined ids can't collide by shifting characters between them.
    expect(listFingerprint(ids('tt12', 'tt3'))).not.toBe(listFingerprint(ids('tt1', 'tt23')));
  });

  it('is short and URL-safe', () => {
    expect(listFingerprint(ids('tt0133093', 'tt0034583'))).toMatch(/^[a-z0-9]{1,7}$/);
  });
});

describe('missingLinkedList', () => {
  const onHand = { name: 'watchlist', fingerprint: 'w1' };

  it('is null when the link is for the list on hand, with the same films', () => {
    expect(missingLinkedList({ list: 'watchlist', fingerprint: 'w1' }, onHand)).toBeNull();
  });

  it('trusts the name of a link made before fingerprints', () => {
    expect(missingLinkedList({ list: 'watchlist', fingerprint: null }, onHand)).toBeNull();
  });

  it('names the linked list when it is another one', () => {
    expect(missingLinkedList({ list: 'sample', fingerprint: 's1' }, onHand)).toEqual({
      name: 'sample',
    });
  });

  it('treats a same-named list with other films as another one', () => {
    expect(missingLinkedList({ list: 'watchlist', fingerprint: 'theirs' }, onHand)).toEqual({
      name: 'watchlist',
    });
  });

  it('is null when the link says nothing to compare', () => {
    expect(missingLinkedList({ list: null, fingerprint: null }, onHand)).toBeNull();
  });

  it('uses the films alone when a link names no list', () => {
    expect(missingLinkedList({ list: null, fingerprint: 'w1' }, onHand)).toBeNull();
    expect(missingLinkedList({ list: null, fingerprint: 'theirs' }, onHand)).toEqual({
      name: null,
    });
  });
});
