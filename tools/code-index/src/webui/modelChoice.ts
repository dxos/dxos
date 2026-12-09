//
// Copyright 2026 DXOS.org
//

import { createSignal } from 'solid-js';

/** Where the picked model is kept, so a reload or another project keeps it. */
const KEY = 'code-index.model';

const read = (): string | undefined => {
  try {
    return window.localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
};

const [picked, setPicked] = createSignal<string | undefined>(read());

/**
 * The model the user picked for their turns, by short name; none for the server's default. A name the server does
 * not offer is ignored there, so one left over from another server is harmless.
 */
export const pickedModel = picked;

export const pickModel = (name: string | undefined): void => {
  setPicked(name);
  try {
    if (name === undefined) {
      window.localStorage.removeItem(KEY);
    } else {
      window.localStorage.setItem(KEY, name);
    }
  } catch {
    // Private browsing can refuse storage; the pick still holds for this page.
  }
};
