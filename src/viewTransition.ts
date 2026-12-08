import { flushSync } from 'react-dom';

/** Which change is animating; the stylesheet picks the choreography from `html[data-swap]`. */
export type SwapKind =
  | 'film'
  | 'clue'
  | 'reveal'
  | 'page-open'
  | 'page-close'
  | 'sheet'
  | 'day-backward'
  | 'day-forward';

/** A stable snapshot name for each film headline. */
export function filmTransitionName(id: string): string {
  return `film-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

let latest = 0;

/**
 * Applies a React state change inside a view transition. Without browser support,
 * or with reduced motion, the change is applied at once.
 */
export function withViewTransition(kind: SwapKind, apply: () => void): void {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || typeof document.startViewTransition !== 'function') {
    apply();
    return;
  }
  const root = document.documentElement;
  const token = ++latest;
  root.dataset.swap = kind;
  const transition = document.startViewTransition(() => flushSync(apply));
  const cleanup = () => {
    // A newer transition may have started meanwhile; it owns the attribute now.
    if (token === latest) delete root.dataset.swap;
  };
  void transition.finished.then(cleanup, cleanup);
}
