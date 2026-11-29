import { useCallback, useEffect, useState } from 'react';
import {
  emptyBuiltinSample,
  loadBuiltinSampleList,
  loadYourList,
  type StoredList,
} from './engine/storage';
import { readPref } from './prefs';

/**
 * The list on screen: yours once it loads from IndexedDB, the bundled sample
 * until then (or when you have none). `refresh` reloads it after a build,
 * rebuild or removal.
 */
export function useYourList() {
  const [list, setList] = useState<StoredList>(emptyBuiltinSample);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const yours = await loadYourList(readPref('activeList'));
    setList(yours ?? (await loadBuiltinSampleList()));
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { list, loaded, refresh };
}
