//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useEffect, useRef } from 'react';

import { SCENE_OVERLAY_ATTRIBUTE } from '@dxos/react-ui-canvas';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { sidewaysScroller } from '../../util/index.ts';

/** A line's height in px, for a wheel that reports its delta in lines. */
const LINE_HEIGHT = 16;

export type FloatingBarProps = Util.ThemedClassName<PropsWithChildren>;

/**
 * A bar floating over the canvas. It is a scene overlay, so the canvas leaves its pointer and wheel to it; a bar that
 * only scrolls sideways also scrolls under a vertical wheel, as a trackpad's two-finger scroll is mostly vertical.
 */
export const FloatingBar = ({ classNames, children }: FloatingBarProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
        return;
      }
      const scroller = event.target instanceof Element ? sidewaysScroller(event.target, root) : undefined;
      if (scroller) {
        event.preventDefault();
        scroller.scrollLeft +=
          event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * LINE_HEIGHT : event.deltaY;
      }
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, []);
  return (
    <div ref={rootRef} role='none' className={mx('absolute', classNames)} {...{ [SCENE_OVERLAY_ATTRIBUTE]: true }}>
      {children}
    </div>
  );
};
