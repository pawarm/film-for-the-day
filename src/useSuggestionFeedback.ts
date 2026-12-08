import { useCallback, useEffect, useState } from 'react';
import { readSuggestionFeedback, writePref, type SuggestionFeedback } from './prefs';

export function useSuggestionFeedback() {
  const [feedback, setFeedback] = useState(readSuggestionFeedback);

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === null || event.key.includes('.suggestionFeedback.')) {
        setFeedback(readSuggestionFeedback());
      }
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  const setFilmFeedback = useCallback((id: string, entry: SuggestionFeedback | null) => {
    writePref(`suggestionFeedback.${id}`, entry ? JSON.stringify(entry) : null);
    setFeedback((previous) => {
      const next = Object.assign(Object.create(null), previous);
      if (entry) next[id] = entry;
      else delete next[id];
      return next;
    });
  }, []);

  return { feedback, setFilmFeedback };
}
