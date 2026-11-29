import { describe, expect, it } from 'vitest';
import { hasPrimaryReason, isPrimaryDate } from '../judgment';
import type { PickResult, TitleRecord } from '../types';

const cinderella: TitleRecord = {
  id: 'tt0042332',
  title: 'Cinderella',
  dates: [],
  directors: ['Wilfred Jackson', 'Hamilton Luske', 'Clyde Geronimi'],
  cast: ['Ilene Woods', 'Eleanor Audley', 'Luis van Rooten', 'Verna Felton', 'Don Barclay'],
};

describe('isPrimaryDate', () => {
  it('counts a premiere, a story date, and a themed day', () => {
    expect(isPrimaryDate({ kind: 'premiere' }, cinderella)).toBe(true);
    expect(isPrimaryDate({ kind: 'story' }, cinderella)).toBe(true);
    expect(isPrimaryDate({ kind: 'thematic' }, cinderella)).toBe(true);
    expect(isPrimaryDate({ kind: 'holiday' }, cinderella)).toBe(true);
  });

  it('counts a director and the first-billed voice, not a supporting voice or a writer', () => {
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Wilfred Jackson', role: 'director' }, cinderella)
    ).toBe(true);
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Ilene Woods', role: 'voice' }, cinderella)
    ).toBe(true);
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Luis van Rooten', role: 'voice' }, cinderella)
    ).toBe(false);
    expect(
      isPrimaryDate({ kind: 'death', person: 'Mack David', role: 'composer' }, cinderella)
    ).toBe(false);
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Don Barclay', role: 'voice' }, cinderella)
    ).toBe(false);
  });

  it('counts on-screen leads, not the fifth-billed actor', () => {
    const prisoners: TitleRecord = {
      id: 'tt1392214',
      title: 'Prisoners',
      dates: [],
      directors: ['Denis Villeneuve'],
      cast: ['Hugh Jackman', 'Jake Gyllenhaal', 'Viola Davis', 'Melissa Leo', 'Dylan Minnette'],
    };
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Hugh Jackman', role: 'cast' }, prisoners)
    ).toBe(true);
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Jake Gyllenhaal', role: 'cast' }, prisoners)
    ).toBe(true);
    expect(
      isPrimaryDate({ kind: 'birth', person: 'Dylan Minnette', role: 'cast' }, prisoners)
    ).toBe(false);
  });
});

describe('hasPrimaryReason', () => {
  it('is true when the day itself has a premiere', () => {
    const pick: PickResult = {
      film: cinderella,
      score: 55,
      has_exact: true,
      reasons: [
        {
          score: 55,
          delta: 0,
          kind: 'premiere',
          confidence: 'high',
          text: 'World premiere',
        },
      ],
    };
    expect(hasPrimaryReason(pick)).toBe(true);
  });

  it('is false when the only exact reason is a supporting voice', () => {
    const pick: PickResult = {
      film: cinderella,
      score: 22,
      has_exact: true,
      reasons: [
        {
          score: 22,
          delta: 0,
          kind: 'birth',
          role: 'voice',
          person: 'Luis van Rooten',
          confidence: 'high',
          text: 'born',
        },
      ],
    };
    expect(hasPrimaryReason(pick)).toBe(false);
  });
});
