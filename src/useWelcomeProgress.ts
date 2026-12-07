import { useCallback, useEffect, useState } from 'react';
import { readPref, writePref } from './prefs';

/** Record the first local visit and expose the completion state for onboarding. */
export function useWelcomeProgress(todayIso: string) {
  const [firstVisit] = useState(() => readPref('firstVisit') ?? todayIso);
  const [complete, setComplete] = useState(() => readPref('welcomeComplete') === 'yes');
  useEffect(() => {
    if (!readPref('firstVisit')) writePref('firstVisit', firstVisit);
    const sync = () => setComplete(readPref('welcomeComplete') === 'yes');
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [firstVisit]);
  const completeWelcome = useCallback(() => {
    writePref('welcomeComplete', 'yes');
    setComplete(true);
  }, []);
  return { firstVisit, complete, completeWelcome };
}
