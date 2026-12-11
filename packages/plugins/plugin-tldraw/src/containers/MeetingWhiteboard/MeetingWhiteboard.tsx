//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo } from 'react';

import { Obj } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import type * as MeetingCapabilities from '@dxos/plugin-meeting/MeetingCapabilities';

import { Tldraw } from '#types';

import { TldrawArticle } from '../TldrawArticle/TldrawArticle.tsx';

export type MeetingWhiteboardProps = MeetingCapabilities.TabProps;

/** tldraw writes its document and page on mount, so the first shape, not the first write, is the first stroke. */
const hasShape = (canvas: Drawing.Canvas) => Object.keys(canvas.content).some((key) => key.startsWith('shape:'));

/** Drafts already handed to `attach`, so a draft is attached once across effect runs. */
const attachedDrafts = new WeakSet<Drawing.Drawing>();

/**
 * A meeting's whiteboard tab. Until someone draws, the drawing exists only in memory, so opening the tab adds
 * nothing to the space; the first shape drawn attaches it to the meeting.
 */
export const MeetingWhiteboard = ({ role, attendableId, subject, attachment, attach }: MeetingWhiteboardProps) => {
  const attached = Drawing.isDrawing(attachment) ? attachment : undefined;
  // A new draft whenever there is no attached drawing, including after the attached one is deleted, and one per
  // subject: a companion switching meetings keeps this component, and a pending stroke must attach to its own meeting.
  const draft = useMemo(
    () => (attached ? undefined : Drawing.make({ canvas: Drawing.makeCanvas({ schema: Tldraw.TLDRAW_SCHEMA }) })),
    [attached, subject],
  );
  const drawing = attached ?? draft;
  const canvas = useResolveRef(drawing?.canvas);

  useEffect(() => {
    if (!draft || !Drawing.isCanvas(canvas)) {
      return;
    }
    const attachOnShape = () => {
      if (!attachedDrafts.has(draft) && hasShape(canvas)) {
        attachedDrafts.add(draft);
        attach(draft);
      }
    };
    const unsubscribe = Obj.subscribe(canvas, attachOnShape);
    return () => {
      unsubscribe();
      // The article saves its pending strokes in its own cleanup, which runs after this one.
      queueMicrotask(attachOnShape);
    };
  }, [draft, canvas, attach]);

  if (!drawing || !Drawing.isCanvas(canvas)) {
    return null;
  }

  return <TldrawArticle role={role} attendableId={attendableId} drawing={drawing} canvas={canvas} />;
};

MeetingWhiteboard.displayName = 'MeetingWhiteboard';
