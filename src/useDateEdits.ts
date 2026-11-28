import { useCallback, useEffect, useState } from 'react';
import { addUserDate, hideDate, showDate, type ListDateEdits } from './engine/dateEdits';
import { loadDateEdits, saveDateEdits } from './engine/storage';
import type { DateEntry } from './engine/types';

/** The dates you hid or added for a list: loaded when the list changes, saved on every edit. */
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

  const persist = useCallback(
    (next: ListDateEdits) => {
      setDateEdits(next);
      void saveDateEdits(listName, next);
    },
    [listName]
  );

  return {
    dateEdits,
    hide: (titleId: string, item: DateEntry) => persist(hideDate(dateEdits, titleId, item)),
    show: (titleId: string, item: DateEntry) => persist(showDate(dateEdits, titleId, item)),
    add: (titleId: string, item: DateEntry) => persist(addUserDate(dateEdits, titleId, item)),
  };
}
