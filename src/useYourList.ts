import { useCallback, useEffect, useState } from 'react';
import {
  emptyBuiltinCollection,
  loadBuiltinCollection,
  loadYourList,
  type StoredList,
} from './engine/storage';
import { readPref } from './prefs';

/**
 * The personal list once it loads from IndexedDB, or the collection when there
 * is no personal list. The collection also fills gaps when enabled.
 * `refresh` reloads the list after a build,
 * rebuild or removal.
 */
export function useYourList(includeCollection = true) {
  const [collection, setCollection] = useState<StoredList | null>(null);
  const [list, setList] = useState<StoredList>(emptyBuiltinCollection);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const yours = await loadYourList(readPref('activeList'));
    const builtin = includeCollection || !yours ? await loadBuiltinCollection() : null;
    setCollection(builtin);
    setList(yours ?? builtin!);
    setLoaded(true);
  }, [includeCollection]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { list, collection, loaded, refresh };
}
