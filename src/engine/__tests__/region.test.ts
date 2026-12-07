import { describe, expect, it } from 'vitest';
import { buildOneRecord } from '../build';
import { thanksgivingDate } from '../calendar';
import { collect, exactMatchIndex } from '../pick';
import { scoreItem } from '../scoring';
import {
  countHomePremieres,
  dateVisibleInRegion,
  nationalReleaseInRegion,
  detectHomeRegion,
  localTitle,
  nationalReleaseWeight,
  parseHomeRegion,
} from '../region';
import type { DateEntry, TitleRecord } from '../types';

function makeTitle(id: string, title: string, dates: DateEntry[]): TitleRecord {
  return { id, title, dates };
}

const on = { year: 2026, month: 1, day: 15 };
const pl: DateEntry = { date: '01-15', year: 2000, kind: 'release_pl', country: 'PL' };
const us: DateEntry = { date: '01-15', year: 2000, kind: 'release_us', country: 'US' };
const gb: DateEntry = { date: '01-15', year: 2000, kind: 'release_gb', country: 'GB' };

const calendarThanksgiving: DateEntry = {
  kind: 'holiday',
  holiday_name: 'thanksgiving',
  source: 'calendar',
  description: 'American Thanksgiving.',
};

const curatedThanksgiving: DateEntry = {
  kind: 'holiday',
  holiday_name: 'thanksgiving',
  source: 'wikipedia',
  description: 'The girls disappear on Thanksgiving.',
};

const calendarChristmas: DateEntry = {
  date: '12-25',
  kind: 'holiday',
  source: 'calendar',
  description: 'Christmas.',
};

const calendarEpiphany: DateEntry = {
  date: '01-06',
  kind: 'holiday',
  source: 'calendar',
  description: 'Epiphany (Three Kings).',
};

describe('home region storage helpers', () => {
  it('parses known region ids and rejects junk', () => {
    expect(parseHomeRegion('pl')).toBe('PL');
    expect(parseHomeRegion('US')).toBe('US');
    expect(parseHomeRegion('gb')).toBe('GB');
    expect(parseHomeRegion('WORLD')).toBe('WORLD');
    expect(parseHomeRegion('de')).toBeNull();
    expect(parseHomeRegion('')).toBeNull();
  });

  it('hints from the browser language only on first visit', () => {
    expect(detectHomeRegion('pl-PL')).toBe('PL');
    expect(detectHomeRegion('en-US')).toBe('US');
    expect(detectHomeRegion('en_GB')).toBe('GB');
    expect(detectHomeRegion('en')).toBe('WORLD');
    expect(detectHomeRegion('de-DE')).toBe('WORLD');
    // The first language we know decides.
    expect(detectHomeRegion(['de-DE', 'pl', 'en-US'])).toBe('PL');
    expect(detectHomeRegion([])).toBe('WORLD');
  });

  it('uses the time zone when language alone gives an ambiguous home', () => {
    expect(detectHomeRegion('en', 'Europe/London')).toBe('GB');
    expect(detectHomeRegion('en-US', 'Europe/Warsaw')).toBe('PL');
    expect(detectHomeRegion('en', 'America/Los_Angeles')).toBe('US');
    expect(detectHomeRegion('en', 'America/Toronto')).toBe('WORLD');
    expect(detectHomeRegion('pl-PL', 'America/New_York')).toBe('PL');
  });

  it('shows the Polish title only when Poland is home', () => {
    expect(localTitle('Network', 'Sieć', 'PL')).toBe('Sieć');
    expect(localTitle('Network', 'Sieć', 'US')).toBeNull();
    expect(localTitle('Casablanca', 'Casablanca', 'PL')).toBeNull();
    expect(localTitle('Casablanca', null, 'PL')).toBeNull();
    // Only a leading article or capitals apart: nothing new to show.
    expect(localTitle('The Matrix', 'Matrix', 'PL')).toBeNull();
    expect(localTitle('An American Werewolf', 'american werewolf', 'PL')).toBeNull();
    expect(localTitle('The Batman', 'Batman: Mroczny', 'PL')).toBe('Batman: Mroczny');
    // Punctuation and diacritics alone are the same title.
    expect(
      localTitle(
        'Demon Slayer -Kimetsu no Yaiba- The Movie: Mugen Train',
        'Demon Slayer: Kimetsu no Yaiba – The Movie: Mugen Train',
        'PL'
      )
    ).toBeNull();
    expect(localTitle('Rashômon', 'Rashomon', 'PL')).toBeNull();
    expect(localTitle('Rashomon', 'Rashōmon', 'PL')).toBeNull();
    expect(localTitle('Spider-Man', 'Spider Man', 'PL')).toBeNull();
    expect(localTitle('Se7en', 'Seven', 'PL')).toBe('Seven');
    expect(localTitle('Spirited Away', 'W krainie bogów', 'PL')).toBe('W krainie bogów');
  });
});

describe('national premiere weights', () => {
  it('gives home 50, the US 42 when it is not home, and 36 otherwise', () => {
    expect(nationalReleaseWeight('PL', 'PL')).toBe(50);
    expect(nationalReleaseWeight('US', 'PL')).toBe(42);
    expect(nationalReleaseWeight('GB', 'PL')).toBe(36);

    expect(nationalReleaseWeight('US', 'US')).toBe(50);
    expect(nationalReleaseWeight('PL', 'US')).toBe(36);
    expect(nationalReleaseWeight('GB', 'US')).toBe(36);

    expect(nationalReleaseWeight('GB', 'GB')).toBe(50);
    expect(nationalReleaseWeight('US', 'GB')).toBe(42);
    expect(nationalReleaseWeight('PL', 'GB')).toBe(36);

    expect(nationalReleaseWeight('PL', 'WORLD')).toBe(36);
    expect(nationalReleaseWeight('US', 'WORLD')).toBe(36);
    expect(nationalReleaseWeight('GB', 'WORLD')).toBe(36);
  });

  it('scores national premieres through the home region', () => {
    expect(scoreItem(pl, on, 0, 'PL')).toBe(50);
    expect(scoreItem(us, on, 0, 'PL')).toBe(42);
    expect(scoreItem(gb, on, 0, 'PL')).toBe(36);

    expect(scoreItem(us, on, 0, 'US')).toBe(50);
    expect(scoreItem(pl, on, 0, 'US')).toBe(36);

    expect(scoreItem(gb, on, 0, 'GB')).toBe(50);
    expect(scoreItem(pl, on, 0, 'WORLD')).toBe(36);
    expect(scoreItem(us, on, 0, 'WORLD')).toBe(36);
  });

  it('ranks a home premiere above a foreign one, and flips when home changes', () => {
    const titles = [makeTitle('pl', 'Polish open', [pl]), makeTitle('us', 'US open', [us])];
    expect(collect(titles, on, 0, 'PL').map((p) => p.film.title)).toEqual([
      'Polish open',
      'US open',
    ]);
    expect(collect(titles, on, 0, 'US').map((p) => p.film.title)).toEqual(['US open']);
    expect(collect(titles, on, 0, 'WORLD').map((p) => p.film.title)).toEqual(['US open']);
  });

  it('counts a national premiere only at home, or the US one anywhere', () => {
    expect(nationalReleaseInRegion(pl, 'PL')).toBe(true);
    expect(nationalReleaseInRegion(pl, 'GB')).toBe(false);
    expect(nationalReleaseInRegion(pl, 'WORLD')).toBe(false);
    expect(nationalReleaseInRegion(gb, 'GB')).toBe(true);
    expect(nationalReleaseInRegion(gb, 'US')).toBe(false);
    expect(nationalReleaseInRegion(us, 'GB')).toBe(true);
    expect(nationalReleaseInRegion(us, 'WORLD')).toBe(true);
    expect(nationalReleaseInRegion({ date: '01-15', year: 2000, kind: 'premiere' }, 'GB')).toBe(
      true
    );
  });

  it('counts home premieres for the coverage badge', () => {
    const titles = [
      makeTitle('a', 'A', [pl, us]),
      makeTitle('b', 'B', [us]),
      makeTitle('c', 'C', [gb]),
    ];
    expect(countHomePremieres(titles, 'PL')).toBe(1);
    expect(countHomePremieres(titles, 'US')).toBe(2);
    expect(countHomePremieres(titles, 'GB')).toBe(1);
    expect(countHomePremieres(titles, 'WORLD')).toBe(0);
  });
});

describe('calendar region tags', () => {
  it('hides calendar-tagged holidays that are not for this home', () => {
    expect(dateVisibleInRegion(calendarThanksgiving, 'US')).toBe(true);
    expect(dateVisibleInRegion(calendarThanksgiving, 'PL')).toBe(false);
    expect(dateVisibleInRegion(calendarThanksgiving, 'GB')).toBe(false);
    expect(dateVisibleInRegion(calendarThanksgiving, 'WORLD')).toBe(false);

    expect(dateVisibleInRegion(calendarEpiphany, 'PL')).toBe(true);
    expect(dateVisibleInRegion(calendarEpiphany, 'US')).toBe(false);
    expect(dateVisibleInRegion(calendarEpiphany, 'WORLD')).toBe(false);

    expect(dateVisibleInRegion(calendarChristmas, 'PL')).toBe(true);
    expect(dateVisibleInRegion(calendarChristmas, 'US')).toBe(true);
    expect(dateVisibleInRegion(calendarChristmas, 'WORLD')).toBe(true);
  });

  it('limits a hand-written line to the homes it names, even on a list built before that', () => {
    const big: DateEntry = {
      date: '11-29',
      kind: 'thematic',
      source: 'curated',
      description:
        "A wish made to Zoltar, a fortune-telling machine, starts it all: a film for St. Andrew's Eve, the night Poles tell fortunes.",
    };
    const braveheart: DateEntry = {
      date: '11-30',
      kind: 'thematic',
      source: 'curated',
      description:
        "St. Andrew is Scotland's patron saint, and this is the story of William Wallace, who fought for Scotland's freedom.",
    };
    const hamilton: DateEntry = {
      date: '07-04',
      kind: 'thematic',
      source: 'curated',
      description:
        'A musical about one of the founding fathers of the United States — a natural choice for Independence Day.',
    };
    for (const line of [big, braveheart]) {
      expect(dateVisibleInRegion(line, 'PL')).toBe(true);
      expect(dateVisibleInRegion(line, 'US')).toBe(false);
      expect(dateVisibleInRegion(line, 'GB')).toBe(false);
      expect(dateVisibleInRegion(line, 'WORLD')).toBe(false);
    }
    expect(dateVisibleInRegion(hamilton, 'US')).toBe(true);
    expect(dateVisibleInRegion(hamilton, 'PL')).toBe(false);
  });

  it('keeps the homes on a line when the list is built', () => {
    const rec = buildOneRecord(
      { id: 'tt1', title: 'Big', year: 1988 },
      {
        id: 'tt1',
        releases: [],
        directors: [],
        writers: [],
        composers: [],
        cast: [],
        subjects: [],
      },
      {},
      new Set(),
      new Set(),
      {
        tt1: [
          {
            date: '11-29',
            kind: 'thematic',
            description: 'fortunes',
            regions: ['PL'],
            source: 'curated',
          },
        ],
      },
      {},
      []
    );
    expect(rec.dates.find((d) => d.description === 'fortunes')?.regions).toEqual(['PL']);
  });

  it('always shows curated and wikipedia dates, including Thanksgiving in Prisoners', () => {
    expect(dateVisibleInRegion(curatedThanksgiving, 'PL')).toBe(true);
    expect(dateVisibleInRegion(curatedThanksgiving, 'US')).toBe(true);
    expect(dateVisibleInRegion(curatedThanksgiving, 'WORLD')).toBe(true);
    expect(dateVisibleInRegion({ date: '11-26', year: 1942, kind: 'premiere' }, 'WORLD')).toBe(
      true
    );
  });

  it('collects calendar Thanksgiving only for the US, and curated Thanksgiving everywhere', () => {
    const thanks = thanksgivingDate(2026);
    const calendarFilm = makeTitle('cal', 'Calendar Turkey', [calendarThanksgiving]);
    const prisoners = makeTitle('tt1392214', 'Prisoners', [curatedThanksgiving]);

    expect(collect([calendarFilm], thanks, 0, 'PL')).toEqual([]);
    expect(collect([calendarFilm], thanks, 0, 'US')[0]?.film.title).toBe('Calendar Turkey');
    expect(collect([calendarFilm], thanks, 0, 'WORLD')).toEqual([]);

    expect(collect([prisoners], thanks, 0, 'PL')[0]?.film.title).toBe('Prisoners');
    expect(collect([prisoners], thanks, 0, 'US')[0]?.film.title).toBe('Prisoners');

    const hasMatchPl = exactMatchIndex([calendarFilm], 'PL');
    const hasMatchUs = exactMatchIndex([calendarFilm], 'US');
    expect(hasMatchPl(thanks)).toBe(false);
    expect(hasMatchUs(thanks)).toBe(true);
  });
});
