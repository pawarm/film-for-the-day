import { useEffect, useState } from 'react';
import { nextLocalMidnight } from '../engine/calendar';
import { revealText } from '../interfaceText';

function secondsToMidnight() {
  const now = new Date();
  return Math.ceil((nextLocalMidnight(now) - now.getTime()) / 1000);
}

export function TicketCountdown() {
  const [remaining, setRemaining] = useState(secondsToMidnight);
  useEffect(() => {
    const update = () => setRemaining(secondsToMidnight());
    const timer = window.setInterval(update, 1000);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, []);

  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor(remaining / 60) % 60;
  const seconds = remaining % 60;
  const clock = [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');

  return (
    <p className="ticket-countdown">
      <span id="next-ticket-label">{revealText.nextTicket}</span>{' '}
      <time role="timer" aria-labelledby="next-ticket-label" dateTime={`PT${remaining}S`}>
        {clock}
      </time>
    </p>
  );
}
