//
// Copyright 2026 DXOS.org
//

import { type RefObject, useLayoutEffect, useState } from 'react';

const OVERSCAN = 8;

export type RowWindow = { first: number; last: number; width: number };

export type RowWindowOptions = {
  viewportRef: RefObject<HTMLElement | null>;
  count: number;
  rowHeight: number;
};

/** The rows to mount. All rows are one height, so the window is arithmetic and nothing is measured. */
export const useRowWindow = ({ viewportRef, count, rowHeight }: RowWindowOptions): RowWindow => {
  const [state, setState] = useState<RowWindow>({ first: 0, last: -1, width: 0 });

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const update = () => {
      const top = Math.floor(viewport.scrollTop / rowHeight);
      const rows = Math.ceil(viewport.clientHeight / rowHeight);
      const next = {
        // Even steps, so scrolling by one row does not render on every row passed.
        first: Math.max(0, Math.floor((top - OVERSCAN) / 4) * 4),
        last: Math.min(count - 1, Math.ceil((top + rows + OVERSCAN) / 4) * 4),
        width: viewport.clientWidth,
      };
      setState((current) =>
        current.first === next.first && current.last === next.last && current.width === next.width ? current : next,
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    viewport.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener('scroll', update);
    };
  }, [viewportRef, count, rowHeight]);

  return state;
};
