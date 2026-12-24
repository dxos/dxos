//
// Copyright 2026 DXOS.org
//

const SCROLLS = /(auto|scroll)/;

/**
 * Where a vertical wheel over `target` goes inside `root`: the nearest box that scrolls sideways, unless a box that
 * scrolls vertically is nearer, which keeps the wheel as it is.
 */
export const sidewaysScroller = (target: Element, root: Element): Element | undefined => {
  for (let element: Element | null = target; element; element = element.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(element);
    if (SCROLLS.test(overflowY) && element.scrollHeight > element.clientHeight) {
      return undefined;
    }
    if (SCROLLS.test(overflowX) && element.scrollWidth > element.clientWidth) {
      return element;
    }
    if (element === root) {
      return undefined;
    }
  }
  return undefined;
};
