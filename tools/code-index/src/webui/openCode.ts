//
// Copyright 2026 DXOS.org
//

/**
 * How one island asks the tree to open a node as a card: the thread's code links name a tree id
 * (`sym:…`, `mod:…`, `pkg:…`), and the tree, a separate island, is the one that can place it.
 */

const OPEN_CODE = 'code-index:open-code';

/** Asks the tree to show the node `id` names as a card. */
export const requestOpen = (id: string): void => {
  window.dispatchEvent(new CustomEvent<string>(OPEN_CODE, { detail: id }));
};

/** Calls `listener` with each id asked for until the returned function is called. */
export const onOpenRequest = (listener: (id: string) => void): (() => void) => {
  const handle = (event: Event) => {
    if (event instanceof CustomEvent && typeof event.detail === 'string') {
      listener(event.detail);
    }
  };
  window.addEventListener(OPEN_CODE, handle);
  return () => window.removeEventListener(OPEN_CODE, handle);
};

/** The tree id a click on a code link names, or none for a click anywhere else. */
export const linkTarget = (target: EventTarget | null): string | undefined => {
  const anchor = target instanceof Element ? target.closest('dx-anchor') : null;
  return anchor?.getAttribute('eid') ?? undefined;
};
