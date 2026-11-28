import { describe, expect, it } from 'vitest';
import { reasonSentence } from '../wording';
import { localTitle } from '../region';
import { cleanFilmLabel } from '../titleLabels';

describe('cleanFilmLabel', () => {
  it('drops Wikipedia-style disambiguation', () => {
    expect(cleanFilmLabel('Titanic (film 1997)')).toBe('Titanic');
    expect(cleanFilmLabel('Halloween (2018 film)')).toBe('Halloween');
    expect(cleanFilmLabel('Frankenweenie (film animowany)')).toBe('Frankenweenie');
    expect(cleanFilmLabel('Dune (2021)')).toBe('Dune');
  });

  it('keeps brackets that are part of the title', () => {
    expect(cleanFilmLabel('(500) Days of Summer')).toBe('(500) Days of Summer');
    expect(cleanFilmLabel('Borat (Cultural Learnings)')).toBe('Borat (Cultural Learnings)');
    expect(cleanFilmLabel(null)).toBeNull();
  });

  it('cleans local titles from lists built before the fix', () => {
    expect(localTitle('Titanic', 'Titanic (film 1997)', 'PL')).toBeNull();
    expect(localTitle('Network', 'Sieć (film)', 'PL')).toBe('Sieć');
  });
});

describe('voice roles', () => {
  it('says a voice actor voices a character', () => {
    expect(
      reasonSentence({
        score: 24,
        delta: 0,
        kind: 'death',
        role: 'voice',
        person: 'Bunta Sugawara',
        confidence: 'high',
        text: '',
        date: '11-28',
        year: 2014,
        age: 12,
      })
    ).toBe('Bunta Sugawara, who voices a character in it, died 12 years ago today.');
  });
});
