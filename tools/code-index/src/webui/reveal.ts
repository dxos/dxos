//
// Copyright 2026 DXOS.org
//

/** A vertical extent, in one coordinate space: an element's or the viewport's top and bottom. */
export type Extent = { readonly top: number; readonly bottom: number };

/**
 * The `scrollTop` that brings `target` wholly into `viewport`, moving as little as possible; `undefined`
 * when it is already wholly in view. A target taller than the viewport is aligned to its top, which is
 * where it is read from.
 */
export const revealScrollTop = (target: Extent, viewport: Extent, scrollTop: number): number | undefined => {
  const height = target.bottom - target.top;
  const room = viewport.bottom - viewport.top;
  if (target.top >= viewport.top && target.bottom <= viewport.bottom) {
    return undefined;
  }
  if (height > room || target.top < viewport.top) {
    return scrollTop + (target.top - viewport.top);
  }
  return scrollTop + (target.bottom - viewport.bottom);
};

/** The nearest ancestor that scrolls vertically. */
const scrollParent = (element: HTMLElement): HTMLElement | undefined => {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
      return parent;
    }
  }
  return undefined;
};

/** How long a revealed element is followed while it grows (its code loading, highlighting). */
const FOLLOW_MS = 2_000;

/**
 * Scrolls `element` wholly into view, and keeps it there while it grows for a moment after: a card is
 * revealed as soon as it is added, before its code has loaded, so revealing it once shows only its top.
 * Any scroll the user starts ends the follow. Returns a function that ends it early.
 */
export const revealElement = (element: HTMLElement): (() => void) => {
  const reveal = (behavior: ScrollBehavior) => {
    const viewport = scrollParent(element);
    if (!viewport) {
      return;
    }
    const top = revealScrollTop(element.getBoundingClientRect(), viewport.getBoundingClientRect(), viewport.scrollTop);
    if (top !== undefined) {
      viewport.scrollTo({ top, behavior });
    }
  };
  reveal('smooth');
  const observer = new ResizeObserver(() => reveal('smooth'));
  observer.observe(element);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    window.removeEventListener('wheel', stop, true);
    window.removeEventListener('touchmove', stop, true);
    window.removeEventListener('keydown', stop, true);
  };
  const timer = setTimeout(stop, FOLLOW_MS);
  window.addEventListener('wheel', stop, true);
  window.addEventListener('touchmove', stop, true);
  window.addEventListener('keydown', stop, true);
  return stop;
};
