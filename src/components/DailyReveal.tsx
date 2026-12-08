import { useLayoutEffect, useRef } from 'react';
import { cardFacts } from '../cardContent';
import { formatIsoDate, type CalDate } from '../engine/calendar';
import { longDate, shortDayMonth } from '../engine/dateLabels';
import type { PickResult } from '../engine/types';
import { reasonClue, WILDCARD_REASON } from '../engine/wording';
import { revealText } from '../interfaceText';
import { ShareLinks } from './ShareLinks';

export function TicketFace({ date, label }: { date: CalDate; label: string }) {
  return (
    <>
      <span className="ticket-face">{label}</span>
      <span className="ticket-stub" aria-hidden="true">
        {shortDayMonth(date)}
      </span>
    </>
  );
}

interface DailyRevealProps {
  date: CalDate;
  isToday: boolean;
  pick: PickResult;
  showingClues: boolean;
  onShowClues: () => void;
  onReveal: () => void;
  shareUrl?: string;
}

export function DailyReveal({
  date,
  isToday,
  pick,
  showingClues,
  onShowClues,
  onReveal,
  shareUrl,
}: DailyRevealProps) {
  const clueHeading = useRef<HTMLHeadingElement>(null);
  const focusClues = useRef(false);
  useLayoutEffect(() => {
    if (showingClues && focusClues.current) {
      clueHeading.current?.focus({ preventScroll: true });
      focusClues.current = false;
    }
  }, [showingClues]);

  const dateLabel = <time dateTime={formatIsoDate(date)}>{longDate(date)}</time>;
  const clues =
    showingClues && pick.kind !== 'wildcard'
      ? [...new Set(cardFacts(pick.reasons, pick.film).map(reasonClue))]
      : [];
  if (showingClues && clues.length === 0) clues.push(WILDCARD_REASON);

  return (
    <main className="card daily-reveal" data-clues={showingClues}>
      {!showingClues && <h1 className="ticket-date">{dateLabel}</h1>}
      {showingClues && (
        <div className="ticket-clues">
          <h1 ref={clueHeading} tabIndex={-1} aria-describedby="ticket-reasons">
            {isToday ? revealText.whyToday : revealText.whyThisDate}
          </h1>
          <div id="ticket-reasons">
            {clues.map((clue, index) => (
              <p className={index === 0 ? 'card-reason' : 'card-reason-extra'} key={clue}>
                {clue}
              </p>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        className="admission-ticket daily-reveal-button"
        onClick={
          showingClues
            ? onReveal
            : () => {
                focusClues.current = true;
                onShowClues();
              }
        }
      >
        <TicketFace
          date={date}
          label={showingClues ? revealText.revealFilm : revealText.readClue}
        />
      </button>
      {!showingClues && (
        <button type="button" className="card-link is-dim" onClick={onReveal}>
          {revealText.skip}
        </button>
      )}
      {shareUrl && (
        <div className="card-links ticket-share">
          <ShareLinks url={shareUrl} sealed />
        </div>
      )}
    </main>
  );
}
