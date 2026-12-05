import { useEffect, useState } from 'react';
import type { ListDateEdits } from './engine/dateEdits';
import { loadDateEdits } from './engine/storage';

/** Load dates previously hidden for this list. */
export function useDateEdits(listName: string) {
  const [dateEdits, setDateEdits] = useState<ListDateEdits>({});

  useEffect(() => {
    let cancelled = false;
    setDateEdits({});
    void loadDateEdits(listName).then((edits) => {
      if (!cancelled) setDateEdits(edits);
    });
    return () => {
      cancelled = true;
    };
  }, [listName]);

  return dateEdits;
}
