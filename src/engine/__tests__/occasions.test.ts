import { describe, expect, it } from 'vitest';
import { loadDefaultCalendar, matchDay, themedDatesFor, withCurrentCalendarNames } from '../themed';
import { occasionSentence, reasonSentence } from '../wording';
import { expandHolidayDates } from '../calendar';
import { holidayLabel, nextOccurrence } from '../dateLabels';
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

  it("doesn't take a subject's day description for the day itself", () => {
    const mardiGras: SubjectFact = {
      rel: 'depicts',
      label: 'Mardi Gras',
      day_in_year: 'Easter − 47 days',
    };
    expect(matchDay(day('easter'), { title: 'The Princess and the Frog' }, [mardiGras])).toBeNull();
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
    expect(occasionSentence('Bastille Day', { by: 'about', on: 'French Revolution' })).toBe(
      "It's Bastille Day, and the film is about the French Revolution."
    );
    expect(
      occasionSentence('Bastille Day', { by: 'features', on: 'Storming of the Bastille' })
    ).toBe("It's Bastille Day, and the film features the Storming of the Bastille.");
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

describe('reasonSentence for a hand-written event', () => {
  const titanic: ScoredReason = {
    score: 10,
    delta: 0,
    kind: 'event',
    confidence: 'high',
    text: 'Titanic',
    description: 'The Titanic sank in the early hours of 15 April 1912.',
    source: 'wikipedia',
    age: 114,
  };

  it('keeps its date and adds the anniversary as a sentence of its own', () => {
    expect(reasonSentence(titanic)).toBe(
      'The Titanic sank in the early hours of 15 April 1912. That was 114 years ago today.'
    );
    expect(reasonSentence(titanic, { isToday: false })).toBe(
      'The Titanic sank in the early hours of 15 April 1912. That was 114 years ago on this day.'
    );
    expect(reasonSentence({ ...titanic, delta: -1 })).toBe(
      'The Titanic sank in the early hours of 15 April 1912. That was 114 years ago.'
    );
    expect(reasonSentence({ ...titanic, age: 1 })).toBe(
      'The Titanic sank in the early hours of 15 April 1912. That was a year ago today.'
    );
  });
});

describe('reasonSentence for a dated Wikidata subject', () => {
  const subjectReason = (kind: string, label: string, when: string, age: number): ScoredReason => ({
    score: 10,
    delta: 0,
    kind,
    confidence: 'medium',
    text: label,
    description: `Wikidata subject / event: ${label} (${when}).`,
    source: 'wikidata',
    age,
  });

  it('says the film shows an event, and how long ago it happened', () => {
    const death = subjectReason('event', 'death of Adolf Hitler', '30 April 1945', 81);
    expect(reasonSentence(death)).toBe(
      'The film shows the death of Adolf Hitler, which happened 81 years ago today.'
    );
    expect(reasonSentence(death, { isToday: false })).toBe(
      'The film shows the death of Adolf Hitler, which happened 81 years ago on this day.'
    );
    expect(reasonSentence({ ...death, delta: 1 })).toBe(
      'The film shows the death of Adolf Hitler, which happened 81 years ago.'
    );
  });

  it('puts "the" only before labels that read as common nouns', () => {
    const shows = (label: string) =>
      reasonSentence(subjectReason('event', label, '5 November 1605', 0));
    expect(shows('Gunpowder Plot')).toBe('The film shows the Gunpowder Plot.');
    expect(shows('1980 Turkish coup d’état')).toBe('The film shows the 1980 Turkish coup d’état.');
    expect(shows('Battle of Shiroyama')).toBe('The film shows the Battle of Shiroyama.');
    expect(shows('The Troubles')).toBe('The film shows The Troubles.');
    expect(shows('Kristallnacht')).toBe('The film shows Kristallnacht.');
  });

  it('sets the story during an event, or on a date with no other name', () => {
    expect(
      reasonSentence(subjectReason('story', 'September 11 attacks', '11 September 2001', 25))
    ).toBe('Part of the story is set during the September 11 attacks.');
    expect(reasonSentence(subjectReason('story', 'October 24, 1988', '24 October 1988', 38))).toBe(
      'Part of the story takes place on 24 October 1988.'
    );
  });
});

describe('withCurrentCalendarNames', () => {
  it("gives an older list's calendar dates the day's name, not the old note", () => {
    const old = {
      dates: [
        {
          date: '02-14',
          kind: 'holiday',
          source: 'calendar',
          description: "Valentine's Day — a film clearly tied to the lovers' holiday.",
        },
        {
          date: '02-14',
          kind: 'story',
          source: 'wikipedia',
          description: "They meet on Valentine's Day.",
        },
      ],
    };
    const [fixed] = withCurrentCalendarNames([old]);
    expect(fixed.dates.map((d) => d.description)).toEqual([
      "Valentine's Day",
      "They meet on Valentine's Day.",
    ]);
  });

  it('leaves lists built with matches as they are', () => {
    const fresh = {
      dates: [
        {
          date: '12-25',
          kind: 'holiday',
          source: 'calendar',
          description: 'Christmas',
          match: { by: 'genre' as const },
        },
      ],
    };
    expect(withCurrentCalendarNames([fresh])[0]).toBe(fresh);
  });
});

describe('the new themed days', () => {
  it('match by title, by listing and for a US home only', () => {
    expect(matchDay(day('groundhog_day'), { title: 'Groundhog Day' })).toEqual({ by: 'title' });
    expect(
      matchDay(day('back_to_the_future_day'), { title: 'Back to the Future Part II' })
    ).toEqual({
      by: 'listed',
    });
    expect(day('independence_us').regions).toEqual(['US']);
  });

  it('tie Bastille Day to the Revolution, and Bloomsday to Joyce but not Odysseus', () => {
    expect(
      matchDay(day('bastille_day'), { title: 'Marie Antoinette' }, [
        subject('main_subject', 'French Revolution'),
      ])
    ).toEqual({ by: 'about', on: 'French Revolution' });
    expect(matchDay(day('bloomsday'), { title: 'Ulysses', genres: ['Adventure'] })).toBeNull();
  });
});

describe('Friday the 13th', () => {
  it('falls on each Friday the 13th, and near ones count as nearby', () => {
    const entry = { kind: 'thematic', holiday_name: 'friday_13th' };
    expect(expandHolidayDates(entry, { year: 2026, month: 11, day: 13 })).toEqual(['11-13', 2026]);
    expect(expandHolidayDates(entry, { year: 2026, month: 11, day: 14 })).toEqual(['11-13', 2026]);
    expect(expandHolidayDates(entry, { year: 2026, month: 11, day: 20 })).toEqual([null, null]);
  });

  it('knows when the next one is', () => {
    const entry = { kind: 'thematic', holiday_name: 'friday_13th' };
    expect(nextOccurrence(entry, { year: 2026, month: 11, day: 14 })).toEqual({
      year: 2027,
      month: 8,
      day: 13,
    });
    expect(nextOccurrence(entry, { year: 2026, month: 11, day: 13 })).toEqual({
      year: 2026,
      month: 11,
      day: 13,
    });
    expect(holidayLabel('friday_13th')).toBe('Friday the 13th');
  });
});
