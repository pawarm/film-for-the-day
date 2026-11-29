import { describe, expect, it } from 'vitest';
import { reasonSentence } from '../wording';
import { localTitle } from '../region';
import { cleanCharacterLabel, cleanFilmLabel } from '../titleLabels';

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

  it('names the character when it is known', () => {
    expect(
      reasonSentence({
        score: 36,
        delta: 0,
        kind: 'birth',
        role: 'cast',
        person: 'Jack Nicholson',
        character: 'Jack Torrance',
        confidence: 'high',
        text: '',
        date: '04-22',
        year: 1937,
        age: 89,
      })
    ).toBe('Jack Nicholson, who plays Jack Torrance, was born 89 years ago today.');
    expect(
      reasonSentence({
        score: 36,
        delta: 0,
        kind: 'birth',
        role: 'voice',
        person: 'Ilene Woods',
        character: 'Cinderella',
        confidence: 'high',
        text: '',
        date: '05-05',
        year: 1929,
        age: 97,
      })
    ).toBe('Ilene Woods, who voices Cinderella, was born 97 years ago today.');
  });

  it('says how a source author is connected, if that date is kept', () => {
    expect(
      reasonSentence({
        score: 36,
        delta: 0,
        kind: 'birth',
        role: 'author',
        person: 'Stephen King',
        confidence: 'high',
        text: '',
        date: '09-21',
        year: 1947,
        age: 79,
      })
    ).toBe('Stephen King, whose work it is based on, was born 79 years ago today.');
  });
});

describe('cleanCharacterLabel', () => {
  it('drops a trailing character disambiguation', () => {
    expect(cleanCharacterLabel('Cinderella (Disney character)')).toBe('Cinderella');
    expect(cleanCharacterLabel('Chihiro (fictional character)')).toBe('Chihiro');
    expect(cleanCharacterLabel('Jack Torrance')).toBe('Jack Torrance');
    expect(cleanCharacterLabel(null)).toBeNull();
  });
});
