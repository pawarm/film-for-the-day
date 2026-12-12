import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [collectionFailed, setCollectionFailed] = useState(false);
  const latestRefresh = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latestRefresh.current;
    const yours = await loadYourList(readPref('activeList'));
    const needsCollection = includeCollection || !yours;
    const builtin = needsCollection ? await loadBuiltinCollection().catch(() => null) : null;
    if (request !== latestRefresh.current) return;

    const activeList = yours ?? builtin;
    setCollection(builtin);
    setList(activeList ?? emptyBuiltinCollection());
    setLoaded(activeList !== null);
    setCollectionFailed(needsCollection && !builtin);
  }, [includeCollection]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { list, collection, loaded, collectionFailed, refresh };
}
