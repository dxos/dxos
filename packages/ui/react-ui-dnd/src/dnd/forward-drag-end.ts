//
// Copyright 2026 DXOS.org
//

/**
 * Reports the end of a drag whose source has left the document, as a dragged tile does when its list closes the gap.
 * The browser then sends `dragend` to the detached element alone, which pragmatic-dnd, listening on the window, misses:
 * a drag released over nothing would last until it had seen some twenty pointer moves.
 */
export const forwardDragEnd = (element: HTMLElement): void => {
  element.addEventListener(
    'dragend',
    (event) => {
      // After a drop pragmatic-dnd has stopped listening, so the event is then without effect.
      if (!element.isConnected) {
        window.dispatchEvent(new DragEvent('dragend', event));
      }
    },
    { once: true },
  );
};
