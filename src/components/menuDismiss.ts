/**
 * Click-outside and keyboard focus leaving the widget both close a top-bar menu.
 * Focus landing on the document is not a leave: changing month removes the
 * focused day, and the menu puts focus on the new one.
 */
export function listenForMenuDismiss(root: HTMLElement, close: () => void): () => void {
  const onPointer = (event: PointerEvent) => {
    if (!root.contains(event.target as Node)) close();
  };
  const onFocusIn = (event: FocusEvent) => {
    const next = event.target as Node | null;
    if (!next || next === document.body || next === document.documentElement) return;
    if (!root.contains(next)) close();
  };
  document.addEventListener('pointerdown', onPointer);
  document.addEventListener('focusin', onFocusIn);
  return () => {
    document.removeEventListener('pointerdown', onPointer);
    document.removeEventListener('focusin', onFocusIn);
  };
}
