/** Register the app-shell worker in a built app. The dev server stays uncached. */
export function registerAppShell(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The page still works when a worker cannot be installed.
    });
  });
}
