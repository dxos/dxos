//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useEffect, useRef, useState } from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollContainer from '@dxos/react-ui/ScrollContainer';

/** Short enough that the card at an edge stays readable. */
const FADE_HEIGHT = 'h-8';

/** A panel body whose list fades out at an edge it has scrolled past, so a cut card reads as more to come. */
export const FadedBody = ({ children }: PropsWithChildren) => {
  const [edges, setEdges] = useState({ top: false, bottom: true });
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = bodyRef.current;
    const handleScroll = ({ target }: Event) => {
      if (target instanceof HTMLElement) {
        const top = target.scrollTop > 0;
        const bottom = target.scrollTop + target.clientHeight < target.scrollHeight - 1;
        setEdges((previous) => (previous.top === top && previous.bottom === bottom ? previous : { top, bottom }));
      }
    };
    // Scroll events do not bubble, and the scroller is inside the list, so they are read on the way down.
    body?.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => body?.removeEventListener('scroll', handleScroll, { capture: true });
  }, []);
  return (
    <Panel.Body classNames='relative' ref={bodyRef}>
      {children}
      <ScrollContainer.Fade edge='top' visible={edges.top} classNames={FADE_HEIGHT} />
      <ScrollContainer.Fade edge='bottom' visible={edges.bottom} classNames={FADE_HEIGHT} />
    </Panel.Body>
  );
};
