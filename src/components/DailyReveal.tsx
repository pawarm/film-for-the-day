import { useLayoutEffect, useRef } from 'react';
import { ticketByline, ticketClues } from '../cardContent';
import { formatIsoDate, type CalDate } from '../engine/calendar';
import { longDate, shortDayMonth } from '../engine/dateLabels';
import type { PickResult } from '../engine/types';
import { WILDCARD_REASON } from '../engine/wording';
import { revealText, welcomeText } from '../interfaceText';
import { ShareLinks } from './ShareLinks';

interface DailyRevealProps {
  date: CalDate;
  isToday: boolean;
  pick: PickResult;
  showingClues: boolean;
  onShowClues: () => void;
  onReveal: () => void;
  shareUrl?: string;
  /** On a visitor's first day: what the app is, and the guessed home country to change. */
  welcome?: { homeLabel?: string; onChangeHome: () => void };
}

export function DailyReveal({
  date,
  isToday,
  pick,
  showingClues,
  onShowClues,
  onReveal,
  shareUrl,
  welcome,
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
  const clues = showingClues ? ticketClues(pick, isToday) : [];
  if (showingClues && clues.length === 0) {
    clues.push({ key: 'wildcard', tag: null, text: WILDCARD_REASON });
  }
  const byline = showingClues ? ticketByline(pick.film) : null;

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
              <p className={index === 0 ? 'card-reason' : 'card-reason-extra'} key={clue.key}>
                {clue.tag && (
                  <span className="fact-tag">
                    {clue.tag}
                    <span className="sr-only">: </span>
                  </span>
                )}
                {clue.text}
              </p>
            ))}
            {byline && <p className="card-meta">{byline}</p>}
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
        <span className="ticket-face">
          {showingClues ? revealText.revealFilm : revealText.readClue}
        </span>
        <span className="ticket-stub" aria-hidden="true">
          {shortDayMonth(date)}
        </span>
      </button>
      {/* After the ticket in the DOM, so Tab reaches the ticket first; it shows under the date. */}
      {!showingClues && welcome && (
        <div className="ticket-intro">
          <p>{welcomeText.intro}</p>
          {welcome.homeLabel && (
            <p className="ticket-home">
              {welcomeText.home(welcome.homeLabel)}
              <span aria-hidden="true"> · </span>
              <button
                type="button"
                className="card-link is-dim"
                aria-label={welcomeText.changeHomeLabel}
                onClick={welcome.onChangeHome}
              >
                {welcomeText.changeHome}
              </button>
            </p>
          )}
        </div>
      )}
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
