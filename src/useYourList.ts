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
 * when you have none. The sample also fills gaps when enabled.
 * `refresh` reloads the list after a build,
 * rebuild or removal.
 */
export function useYourList(includeSample = true) {
  const [sample, setSample] = useState<StoredList | null>(null);
  const [list, setList] = useState<StoredList>(emptyBuiltinSample);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const yours = await loadYourList(readPref('activeList'));
    const builtin = includeSample || !yours ? await loadBuiltinSampleList() : null;
    setSample(builtin);
    setList(yours ?? builtin!);
    setLoaded(true);
  }, [includeSample]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { list, sample, loaded, refresh };
}
