// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DailyReveal } from '../DailyReveal';
import type { PickResult } from '../../engine/types';
import { welcomeText } from '../../interfaceText';

afterEach(cleanup);

const pick: PickResult = {
  film: { id: 'tt0065234', title: 'Z', year: 1969, type: 'movie', dates: [] },
  score: 10,
  reasons: [
    {
      score: 10,
      delta: 0,
      kind: 'release_us',
      confidence: 'high',
      text: 'US premiere',
      date: '12-08',
      year: 1969,
      age: 57,
    },
  ],
  has_exact: true,
};

function renderTicket(props: Partial<Parameters<typeof DailyReveal>[0]> = {}) {
  return render(
    <DailyReveal
      date={{ year: 2026, month: 12, day: 8 }}
      isToday
      pick={pick}
      showingClues={false}
      onShowClues={() => {}}
      onReveal={() => {}}
      {...props}
    />
  );
}

describe('DailyReveal welcome', () => {
  it('says what the ticket is and lets a new visitor change the guessed country', () => {
    const onChangeHome = vi.fn();
    renderTicket({ welcome: { homeLabel: 'Poland', onChangeHome } });
    expect(screen.getByText(welcomeText.intro)).toBeTruthy();
    expect(screen.getByText(/Home country: Poland/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change home country' }));
    expect(onChangeHome).toHaveBeenCalledOnce();
  });

  it('reaches the ticket before the Change link', () => {
    renderTicket({ welcome: { homeLabel: 'Poland', onChangeHome: () => {} } });
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? '');
    expect(names.indexOf('Change home country')).toBeGreaterThan(0);
  });

  it("leaves the country out of a friend's ticket, and the line out once the clue is open", () => {
    const { rerender } = renderTicket({ welcome: { onChangeHome: () => {} } });
    expect(screen.getByText(welcomeText.intro)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change home country' })).toBeNull();
    rerender(
      <DailyReveal
        date={{ year: 2026, month: 12, day: 8 }}
        isToday
        pick={pick}
        showingClues
        onShowClues={() => {}}
        onReveal={() => {}}
        welcome={{ homeLabel: 'Poland', onChangeHome: () => {} }}
      />
    );
    expect(screen.queryByText(welcomeText.intro)).toBeNull();
  });

  it('shows nothing extra without a welcome', () => {
    renderTicket();
    expect(screen.queryByText(welcomeText.intro)).toBeNull();
  });
});
