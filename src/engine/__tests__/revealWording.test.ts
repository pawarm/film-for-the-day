import { describe, expect, it } from 'vitest';
import type { ScoredReason } from '../types';
import { reasonClue } from '../wording';

const hidden = {
  title: 'The Mystery Film',
  person: 'Private Person',
  character: 'Private Character',
};

const rawReason = Object.values(hidden).join(' / ');
const reason = {
  score: 1,
  delta: 0,
  confidence: 'high',
  person: hidden.person,
  character: hidden.character,
  description: rawReason,
  text: rawReason,
} satisfies Omit<ScoredReason, 'kind'>;

describe('reason clues', () => {
  it.each([
    [{ kind: 'birth', role: 'composer', year: 1928 }, 'Its composer was born on this day in 1928.'],
    [{ kind: 'death', role: 'director' }, 'Its director died on this day.'],
    [{ kind: 'birth', role: 'cast' }, 'One of its actors was born on this day.'],
    [{ kind: 'birth', role: 'voice' }, 'One of its voice actors was born on this day.'],
    [{ kind: 'birth', role: rawReason }, 'Someone who worked on the film was born on this day.'],
    [{ kind: 'release_pl', year: 1976 }, 'The film premiered in Poland on this day in 1976.'],
    [
      { kind: 'release_us', release_stage: 'wide' as const, delta: -2 },
      'The film opened across the US 2 days ago.',
    ],
    [{ kind: 'story' }, 'Part of its story takes place on this date.'],
    [{ kind: 'event' }, 'The film is connected to an event on this day.'],
    [{ kind: 'holiday' }, 'The film fits a special occasion on today’s calendar.'],
    [
      { kind: 'thematic', match: { by: 'title' as const, on: rawReason }, delta: 1 },
      'The film fits a special occasion tomorrow.',
    ],
  ])('describes %j without identifying the film or its people', (overrides, expected) => {
    const clue = reasonClue({ ...reason, ...overrides });
    expect(clue).toBe(expected);
    for (const secret of Object.values(hidden)) expect(clue).not.toContain(secret);
  });
});
