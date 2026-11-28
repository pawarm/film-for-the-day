import { useCallback, useEffect, useState } from 'react';
import { getBuiltinSampleList, loadYourList, type StoredList } from './engine/storage';
import { readPref } from './prefs';

/**
 * The list on screen: yours once it loads from IndexedDB, the bundled sample
 * until then (or when you have none). `refresh` reloads it after a build,
 * rebuild or removal.
 */
export function useYourList() {
  const [sample] = useState(getBuiltinSampleList);
  const [yours, setYours] = useState<StoredList | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    setYours(await loadYourList(readPref('activeList')));
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { list: yours ?? sample, loaded, refresh };
}
