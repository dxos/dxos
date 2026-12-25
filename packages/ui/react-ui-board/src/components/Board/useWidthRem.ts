//
// Copyright 2026 DXOS.org
//

import { type RefObject, useLayoutEffect, useState } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';

/** The element's content width in rem, tracked as it resizes: the `width` that {@link fitBoard} takes. */
export const useWidthRem = (ref: RefObject<HTMLElement | null>): number | undefined => {
  const remInPx = Hooks.usePx(1);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const update = () => setWidth(element.clientWidth / remInPx);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, remInPx]);
  return width;
};
