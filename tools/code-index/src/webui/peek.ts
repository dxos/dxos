//
// Copyright 2026 DXOS.org
//

/** Where a peeked name sits on screen, for the popup to open beside it. */
export type PeekAnchor = { readonly left: number; readonly top: number; readonly bottom: number };

export type Peek = { readonly name: string; readonly anchor: PeekAnchor };

/** How long ⌘ must rest on a name before its card opens: a pointer passing over code opens nothing. */
export const PEEK_DELAY = 350;

/** How long a popup outlives the pointer leaving its name, so the pointer can cross into it. */
export const PEEK_GRACE = 250;

/**
 * Decides when a peek opens and closes: `hover` a name to open it after `PEEK_DELAY` (the same name
 * hovered again keeps the pending one), `leave` to close it after `PEEK_GRACE`; `enter` (the pointer
 * is in the popup) holds it open whatever the code under it reports, until `exit`; `close` at once.
 */
export const makePeeker = (onChange: (peek: Peek | undefined) => void, delay = PEEK_DELAY, grace = PEEK_GRACE) => {
  let pending: { readonly name: string; readonly timer: number } | undefined;
  let closing: number | undefined;
  let open: string | undefined;
  // The code below a popup reports the pointer leaving it in whatever order the browser chooses.
  let inside = false;

  const cancelPending = () => {
    if (pending) {
      window.clearTimeout(pending.timer);
      pending = undefined;
    }
  };
  const cancelClosing = () => {
    if (closing !== undefined) {
      window.clearTimeout(closing);
      closing = undefined;
    }
  };
  const close = () => {
    inside = false;
    cancelPending();
    cancelClosing();
    if (open !== undefined) {
      open = undefined;
      onChange(undefined);
    }
  };

  const leave = () => {
    cancelPending();
    if (open !== undefined && closing === undefined && !inside) {
      closing = window.setTimeout(() => {
        closing = undefined;
        close();
      }, grace);
    }
  };

  return {
    hover: (name: string, anchor: PeekAnchor) => {
      cancelClosing();
      if (open === name || pending?.name === name) {
        return;
      }
      cancelPending();
      pending = {
        name,
        timer: window.setTimeout(() => {
          pending = undefined;
          open = name;
          onChange({ name, anchor });
        }, delay),
      };
    },
    leave,
    enter: () => {
      inside = true;
      cancelClosing();
    },
    exit: () => {
      inside = false;
      leave();
    },
    close,
  };
};
