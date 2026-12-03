// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { factLine, FilmDetailModal } from '../FilmDetailModal';
import type { HomeRegion } from '../../engine/region';
import type { TitleRecord } from '../../engine/types';

afterEach(cleanup);

const godzilla: TitleRecord = {
  id: 'tt23289160',
  title: 'Godzilla Minus One',
  year: 2023,
  directors: ['Takashi Yamazaki'],
  cast: ['Sakura Andō'],
  dates: [
    { date: '02-18', year: 1986, kind: 'birth', person: 'Sakura Andō', role: 'cast' },
    {
      date: '11-01',
      year: 2023,
      kind: 'premiere',
      description: 'World premiere (Tokyo International Film Festival) 1 November 2023',
    },
    { date: '12-01', year: 2023, kind: 'release_pl', country: 'PL', description: 'Polish premiere 1 December 2023' },
    { date: '12-01', year: 2023, kind: 'release_us', country: 'US', description: 'US premiere 1 December 2023' },
    { date: '12-15', year: 2023, kind: 'release_gb', country: 'GB', description: 'UK premiere 15 December 2023' },
  ],
};

function renderSheet(homeRegion: HomeRegion = 'PL', overrides = {}) {
  const props = {
    film: godzilla,
    homeRegion,
    defaultIso: '2026-11-30',
    today: { year: 2027, month: 7, day: 1 },
    onClose: vi.fn(),
    onJumpTo: vi.fn(),
    onHideDate: vi.fn(),
    onShowDate: vi.fn(),
    ...overrides,
  };
  render(<FilmDetailModal {...props} />);
  return props;
}

const rowTexts = () =>
  Array.from(document.querySelectorAll('.fact-row')).map((row) =>
    [row.querySelector('.fact-day')?.textContent, row.querySelector('.fact-main')?.textContent].join(' ')
  );

describe('FilmDetailModal', () => {
  it('lists a repeated director once', () => {
    renderSheet('PL', {
      film: { ...godzilla, directors: ['Kevin Costner', 'Kevin Costner'], writers: ['Michael Blake'] },
    });
    expect(screen.getByText('Director')).toBeTruthy();
    expect(screen.queryByText('Directors')).toBeNull();
    expect(screen.getByText('Kevin Costner')).toBeTruthy();
    expect(screen.getByText('Writer')).toBeTruthy();
    expect(screen.getByText('Michael Blake')).toBeTruthy();
  });

  it('folds a world premiere in the US with the US premiere, and leaves supporting voices off', () => {
    const film: TitleRecord = {
      id: 'tt0042332',
      title: 'Cinderella',
      year: 1950,
      directors: ['Wilfred Jackson'],
      cast: ['Ilene Woods', 'Eleanor Audley', 'Luis van Rooten', 'Don Barclay'],
      dates: [
        {
          date: '02-15',
          year: 1950,
          kind: 'premiere',
          description: 'World premiere (United States) 15 February 1950',
        },
        {
          date: '02-15',
          year: 1950,
          kind: 'release_us',
          country: 'US',
          description: 'US premiere 15 February 1950',
        },
        {
          date: '11-29',
          year: 1906,
          kind: 'birth',
          person: 'Luis van Rooten',
          role: 'voice',
        },
        {
          date: '12-26',
          year: 1892,
          kind: 'birth',
          person: 'Don Barclay',
          role: 'voice',
        },
        {
          date: '01-24',
          year: 1906,
          kind: 'birth',
          person: 'Wilfred Jackson',
          role: 'director',
        },
      ],
    };
    renderSheet('PL', { film });
    const texts = rowTexts();
    expect(texts.filter((t) => t.includes('February') || t.includes('premiere'))).toHaveLength(1);
    expect(texts.some((t) => t.includes('World premiere in the United States'))).toBe(true);
    expect(texts.some((t) => t === '15 Feb US premiere')).toBe(false);
    expect(screen.queryByText('In the credits')).toBeNull();
    expect(rowTexts().some((t) => t.includes('Luis van Rooten'))).toBe(false);
    expect(rowTexts().some((t) => t.includes('Don Barclay'))).toBe(false);
    expect(rowTexts().some((t) => t.includes('Wilfred Jackson'))).toBe(true);
  });

  it('hides both dates of a collapsed premiere', () => {
    const film: TitleRecord = {
      ...godzilla,
      dates: [
        {
          date: '02-15',
          year: 1950,
          kind: 'premiere',
          description: 'World premiere (United States) 15 February 1950',
        },
        {
          date: '02-15',
          year: 1950,
          kind: 'release_us',
          country: 'US',
          description: 'US premiere 15 February 1950',
        },
      ],
    };
    const props = renderSheet('PL', { film, defaultIso: '2026-02-15' });
    fireEvent.click(screen.getByRole('button', { name: /^Hide this date/ }));
    expect(props.onHideDate).toHaveBeenCalledWith(
      'tt23289160',
      expect.arrayContaining([
        expect.objectContaining({ kind: 'premiere' }),
        expect.objectContaining({ kind: 'release_us' }),
      ])
    );
  });

  it('lists dates soonest first from the day on screen', () => {
    renderSheet('PL');
    expect(rowTexts()).toEqual([
      '1 Dec Polish premiere',
      '1 Dec US premiere',
      '18 Feb Sakura Andō',
      '1 Nov World premiere at the Tokyo International Film Festival',
    ]);
  });

  it('marks the turn of the year once, instead of a year on every row', () => {
    renderSheet('PL');
    const items = Array.from(document.querySelectorAll('.fact-rows > li')).map((li) =>
      li.classList.contains('fact-year') ? li.textContent : 'row'
    );
    expect(items).toEqual(['row', 'row', '2027', 'row', 'row']);
  });

  it("leaves out other countries' premieres", () => {
    renderSheet('GB');
    expect(rowTexts().some((t) => t.includes('Polish premiere'))).toBe(false);
    expect(rowTexts()[0]).toBe('1 Dec US premiere');
    expect(rowTexts()).toContain('15 Dec UK premiere');
  });

  it('jumps to a date and closes', () => {
    const props = renderSheet('PL');
    fireEvent.click(screen.getByRole('button', { name: 'Go to 18 February 2027' }));
    expect(props.onJumpTo).toHaveBeenCalledWith({ year: 2027, month: 2, day: 18 });
    expect(props.onClose).toHaveBeenCalled();
  });

  it('hides a date', () => {
    const props = renderSheet('PL');
    fireEvent.click(
      screen.getByRole('button', { name: 'Hide this date, 1 December 2026, Polish premiere' })
    );
    expect(props.onHideDate).toHaveBeenCalledWith('tt23289160', godzilla.dates[2]);
  });

  it('leaves a hidden date where it was', () => {
    const film: TitleRecord = {
      ...godzilla,
      dates: godzilla.dates.map((d) => (d.kind === 'release_pl' ? { ...d, hidden: true } : d)),
    };
    renderSheet('PL', { film });
    expect(rowTexts()[0]).toBe('1 Dec Polish premiere');
    expect(document.querySelector('.fact-row')?.classList.contains('is-hidden')).toBe(true);
    expect(document.querySelector('.fact-row .fact-detail')?.textContent).toContain('hidden');
    expect(
      screen.getByRole('button', { name: 'Show this date again, 1 December 2026, Polish premiere' })
    ).toBeTruthy();
  });

  it('names go to, show, and hide with the date, and leaves a future day disabled', () => {
    renderSheet('PL');
    expect(
      (screen.getByRole('button', { name: 'Go to 18 February 2027' }) as HTMLButtonElement).disabled
    ).toBe(false);
    const future = screen.getByRole('button', { name: '1 November 2027' }) as HTMLButtonElement;
    expect(future.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Go to 1 November 2027' })).toBeNull();
    expect(
      (
        screen.getByRole('button', {
          name: 'Hide this date, 1 November 2027, World premiere at the Tokyo International Film Festival',
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false);
  });

  it('says when one hidden date takes the film off the day', () => {
    const film: TitleRecord = {
      ...godzilla,
      dates: godzilla.dates
        .filter((d) => d.kind !== 'release_us')
        .map((d) => (d.date === '12-01' ? { ...d, hidden: true } : d)),
    };
    renderSheet('PL', { film, defaultIso: '2027-12-01' });
    expect(screen.getByRole('status').textContent).toBe(
      'This film is off 1 December 2027 because a date is hidden.'
    );
  });

  it('uses the plural when more than one date is hidden', () => {
    const film: TitleRecord = {
      ...godzilla,
      dates: godzilla.dates.map((d) => (d.date === '12-01' ? { ...d, hidden: true } : d)),
    };
    renderSheet('PL', { film, defaultIso: '2027-12-01' });
    expect(screen.getByRole('status').textContent).toBe(
      'This film is off 1 December 2027 because dates are hidden.'
    );
  });

  it('stays quiet when another date still puts the film on the day', () => {
    const film: TitleRecord = {
      ...godzilla,
      dates: godzilla.dates.map((d) => (d.kind === 'release_pl' ? { ...d, hidden: true } : d)),
    };
    renderSheet('PL', { film, defaultIso: '2027-12-01' });
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('factLine', () => {
  it('reads a person date without repeating the day', () => {
    expect(factLine(godzilla.dates[0])).toEqual({ main: 'Sakura Andō', detail: ['Cast', 'born 1986'] });
    expect(
      factLine({ date: '11-28', year: 2014, kind: 'death', person: 'Bunta Sugawara', role: 'voice' })
    ).toEqual({ main: 'Bunta Sugawara', detail: ['Voice', 'died 2014'] });
  });
});
