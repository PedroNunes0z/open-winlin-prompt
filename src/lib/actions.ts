import type { Action } from 'svelte/action';

/** Fecha menus/popovers ao clicar fora. */
export const clickOutside: Action<HTMLElement, () => void> = (node, handler) => {
  let current = handler;

  const onPointerDown = (event: PointerEvent) => {
    if (!node.contains(event.target as Node)) current?.();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') current?.();
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown);

  return {
    update(next: () => void) {
      current = next;
    },
    destroy() {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    },
  };
};
