import { useEffect, useState } from 'react';
import type { ListDateEdits } from './engine/dateEdits';
import type { DatesDataset } from './engine/types';
import { loadDateEdits } from './engine/storage';

/** Load dates previously hidden for this list. */
export function useDateEdits(listName: string, dataset?: DatesDataset | null) {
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
  }, [listName, dataset]);

  return dateEdits;
}
