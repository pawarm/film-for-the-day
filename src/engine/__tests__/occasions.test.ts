import { describe, expect, it } from 'vitest';
import { loadDefaultCalendar, matchDay, themedDatesFor, withCurrentCalendarNames } from '../themed';
import { occasionSentence, reasonSentence } from '../wording';
import type { ScoredReason, SubjectFact, ThemedDay } from '../types';

const day = (id: string): ThemedDay => {
  const found = loadDefaultCalendar().find((d) => d.id === id);
  if (!found) throw new Error(`no themed day ${id}`);
  return found;
};

const subject = (rel: string, label: string): SubjectFact => ({ rel, label });

describe('matchDay', () => {
  it('prefers where the story is set over what it shows', () => {
    const subjects = [subject('depicts', 'Christmas tree'), subject('set_in_period', 'Christmas')];
    expect(matchDay(day('christmas'), { title: 'Some Film' }, subjects)).toEqual({
      by: 'setting',
      on: 'Christmas',
    });
  });

  it('says what the film shows, with its own word', () => {
    expect(
      matchDay(day('midsummer'), { title: 'Midsommar' }, [subject('depicts', 'Midsummer')])
    ).toEqual({ by: 'features', on: 'Midsummer' });
  });

  it('falls back to the genre, then the title', () => {
    expect(matchDay(day('christmas'), { title: 'Elf', genres: ['Comedy', 'Christmas'] })).toEqual({
      by: 'genre',
      on: 'Christmas',
    });
    expect(matchDay(day('halloween'), { title: 'Halloween Kills', genres: ['Horror'] })).toEqual({
      by: 'title',
    });
  });

  it('knows films the calendar lists by title', () => {
    expect(matchDay(day('alien_day'), { title: 'Aliens' })).toEqual({ by: 'listed' });
  });

  it('is null when nothing ties the film to the day', () => {
    expect(matchDay(day('christmas'), { title: 'Heat', genres: ['Crime'] })).toBeNull();
  });

  it('gives calendar dates the day name, not the editing note', () => {
    const [entry] = themedDatesFor({ title: 'Elf', genres: ['Christmas'] }, [], [day('christmas')]);
    expect(entry.description).toBe('Christmas');
    expect(entry.match).toEqual({ by: 'genre', on: 'Christmas' });
  });
});

describe('occasionSentence', () => {
  it('words each kind of match', () => {
    expect(occasionSentence('Christmas', { by: 'setting', on: 'Christmas' })).toBe(
      "It's Christmas, when the story is set."
    );
    expect(occasionSentence('Christmas', { by: 'about', on: 'Christmas' })).toBe(
      "It's Christmas, which the film is about."
    );
    expect(occasionSentence('Midsummer Eve', { by: 'features', on: 'Midsummer' })).toBe(
      "It's Midsummer Eve, and the film features Midsummer."
    );
    expect(occasionSentence('Christmas Eve', { by: 'genre', on: 'Christmas' })).toBe(
      "It's Christmas Eve, and it's a Christmas film."
    );
    expect(occasionSentence('Halloween', { by: 'genre', on: 'Horror film' })).toBe(
      "It's Halloween, and it's a horror film."
    );
    expect(occasionSentence('Easter', { by: 'genre', on: 'Easter' })).toBe(
      "It's Easter, and it's an Easter film."
    );
    expect(occasionSentence('Halloween', { by: 'title' })).toBe(
      "It's Halloween, and it's right there in the title."
    );
  });
});

describe('reasonSentence for a themed day', () => {
  const reason: ScoredReason = {
    score: 10,
    delta: 0,
    kind: 'holiday',
    confidence: 'medium',
    text: 'Christmas',
    description: 'Christmas',
    date: '12-25',
    match: { by: 'genre', on: 'Christmas' },
  };

  it('says why on its own day, and just the name from a nearby one', () => {
    expect(reasonSentence(reason)).toBe("It's Christmas, and it's a Christmas film.");
    expect(reasonSentence({ ...reason, delta: -1 })).toBe('Christmas.');
  });

  it('keeps the old wording for lists built before matches were kept', () => {
    expect(reasonSentence({ ...reason, match: undefined })).toBe('Christmas.');
  });
});

describe('withCurrentCalendarNames', () => {
  it("gives an older list's calendar dates the day's name, not the old note", () => {
    const old = {
      dates: [
        { date: '02-14', kind: 'holiday', source: 'calendar', description: "Valentine's Day — a film clearly tied to the lovers' holiday." },
        { date: '02-14', kind: 'story', source: 'wikipedia', description: 'They meet on Valentine\'s Day.' },
      ],
    };
    const [fixed] = withCurrentCalendarNames([old]);
    expect(fixed.dates.map((d) => d.description)).toEqual([
      "Valentine's Day",
      "They meet on Valentine's Day.",
    ]);
  });

  it('leaves lists built with matches as they are', () => {
    const fresh = { dates: [{ date: '12-25', kind: 'holiday', source: 'calendar', description: 'Christmas', match: { by: 'genre' as const } }] };
    expect(withCurrentCalendarNames([fresh])[0]).toBe(fresh);
  });
});
