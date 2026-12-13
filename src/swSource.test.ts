import { describe, expect, it } from 'vitest';
import { serviceWorkerSource, shellCacheName, shellCachePrefix } from './swSource';

describe('app shell worker', () => {
  it('names a cache from the built files, and keeps the development app apart', () => {
    expect(shellCachePrefix('production')).toBe('fftd-shell-');
    expect(shellCachePrefix('pages-preview')).toBe('fftd-dev-shell-');
    const first = shellCacheName('fftd-shell-', ['./index.html', './assets/app.js']);
    const renamed = shellCacheName('fftd-shell-', ['./index.html', './assets/app-next.js']);
    expect(first).not.toBe(renamed);
    expect(first.startsWith('fftd-shell-')).toBe(true);
    expect(shellCacheName('fftd-dev-shell-', ['./index.html'])).not.toBe(
      shellCacheName('fftd-shell-', ['./index.html'])
    );
  });

  it('asks the network before the cache for a navigation, and does not cache its own script', () => {
    const source = serviceWorkerSource('fftd-shell-abc', 'fftd-shell-', [
      './index.html',
      './assets/app.js',
    ]);
    expect(source).not.toContain('skipWaiting');
    expect(source).not.toContain('./sw.js"');
    const navigate = source.indexOf("request.mode === 'navigate'");
    const fetchCall = source.indexOf('fetch(request)', navigate);
    const fallback = source.indexOf(".match('./index.html'", navigate);
    expect(navigate).toBeGreaterThan(-1);
    expect(fetchCall).toBeGreaterThan(navigate);
    expect(fallback).toBeGreaterThan(fetchCall);
    expect(source).toContain('key.startsWith(PREFIX) && key !== CACHE');
    expect(source).toContain('ignoreVary: true');
  });
});
