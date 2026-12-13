/**
 * The app shell's cache name. It changes when the built files change, and the
 * development PWA uses its own prefix so it never clears the production cache.
 * Both live on the same origin.
 */
export function shellCacheName(prefix: string, files: readonly string[]): string {
  const text = [...files].sort().join('\n');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function shellCachePrefix(mode: string): string {
  return mode === 'pages-preview' ? 'fftd-dev-shell-' : 'fftd-shell-';
}

/**
 * A service worker that opens the last shell offline, and still picks up a
 * deploy. A navigation asks the network first and stores that page, so a
 * refresh is the new build while the network is up. Offline, it falls back
 * to the stored page. Hashed files are served from the cache when present.
 * The worker script itself is never cached here: the browser checks it for
 * updates. A new worker waits until this page is gone before it takes over,
 * so a deploy cannot pull a file out from under the open tab.
 */
export function serviceWorkerSource(
  cacheName: string,
  prefix: string,
  files: readonly string[]
): string {
  const precache = JSON.stringify(files);
  return `const CACHE = ${JSON.stringify(cacheName)};
const PREFIX = ${JSON.stringify(prefix)};
const PRECACHE = ${precache};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((fresh) => {
          const copy = fresh.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          return fresh;
        })
        .catch(() =>
          caches
            .match('./index.html', { ignoreVary: true, ignoreSearch: true })
            .then((cached) => cached || Promise.reject(new Error('offline')))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreVary: true, ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((fresh) => {
        if (fresh.ok) {
          const copy = fresh.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return fresh;
      });
    })
  );
});
`;
}
