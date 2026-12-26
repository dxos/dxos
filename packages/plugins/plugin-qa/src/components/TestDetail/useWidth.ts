//
// Copyright 2026 DXOS.org
//

import { useLayoutEffect, useState } from 'react';

/** The width an element has been given, for a drawing whose text must not scale with it. */
export const useWidth = () => {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, width };
};
