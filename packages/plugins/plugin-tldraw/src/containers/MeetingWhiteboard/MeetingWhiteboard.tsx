//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo } from 'react';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Obj } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';

import { Tldraw } from '#types';

import { TldrawArticle } from '../TldrawArticle/TldrawArticle.tsx';

export type MeetingWhiteboardProps = AppCapabilities.ObjectTabProps;

/** tldraw writes its document and page on mount, so the first shape, not the first write, is the first stroke. */
const hasShape = (canvas: Drawing.Canvas) => Object.keys(canvas.content).some((key) => key.startsWith('shape:'));

/**
 * A meeting's whiteboard tab. Until someone draws, the drawing exists only in memory, so opening the tab adds
 * nothing to the space; the first shape drawn attaches it to the meeting.
 */
export const MeetingWhiteboard = ({ role, attendableId, attachment, attach }: MeetingWhiteboardProps) => {
  const attached = Drawing.isDrawing(attachment) ? attachment : undefined;
  // A new draft whenever there is no attached drawing, including after the attached one is deleted.
  const draft = useMemo(
    () => (attached ? undefined : Drawing.make({ canvas: Drawing.makeCanvas({ schema: Tldraw.TLDRAW_SCHEMA }) })),
    [attached],
  );
  const drawing = attached ?? draft;
  const canvas = useResolveRef(drawing?.canvas);

  useEffect(() => {
    if (!draft || !Drawing.isCanvas(canvas)) {
      return;
    }
    const unsubscribe = Obj.subscribe(canvas, () => {
      if (hasShape(canvas)) {
        unsubscribe();
        attach(draft);
      }
    });
    return unsubscribe;
  }, [draft, canvas, attach]);

  if (!drawing || !Drawing.isCanvas(canvas)) {
    return null;
  }

  return <TldrawArticle role={role} attendableId={attendableId} drawing={drawing} canvas={canvas} />;
};

MeetingWhiteboard.displayName = 'MeetingWhiteboard';
