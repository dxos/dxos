//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useRef } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Entity, Obj } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import type * as MeetingCapabilities from '@dxos/plugin-meeting/MeetingCapabilities';
import { useManagerOptional } from '@dxos/react-ui-attention';
import { Scene } from '@dxos/scene';

import { makeCanvas } from '#model';
import { Canvas } from '#types';

import { CanvasArticle } from '../CanvasArticle/CanvasArticle.tsx';
import { CanvasProfileContext, WHITEBOARD_PROFILE } from '../CanvasArticle/profile.ts';
import { canvasViewAspect } from '../CanvasArticle/view-state.ts';

export type MeetingWhiteboardProps = MeetingCapabilities.TabProps;

/** Whether any of the canvas's layouts holds an element: the first shape drawn is the first one. */
const hasElement = (canvas: Canvas.Canvas) =>
  canvas.layouts.some((ref) => {
    const layout = ref.target;
    return Obj.instanceOf(Scene.Layout2D, layout) && Object.keys(layout.elements).length > 0;
  });

/** Drafts already handed to `attach`, so a draft is attached once across effect runs. */
const attachedDrafts = new WeakSet<Drawing.Drawing>();

/**
 * A meeting's whiteboard tab: a canvas under the whiteboard profile. Until someone draws, the drawing exists only in
 * memory, so opening the tab adds nothing to the space; the first shape drawn attaches it (and the canvas's model,
 * layout and scene, which it references) to the meeting.
 */
export const MeetingWhiteboard = ({ role, attendableId, subject, attachment, attach }: MeetingWhiteboardProps) => {
  const attached = Drawing.isDrawing(attachment) ? attachment : undefined;
  // A new draft whenever there is no attached drawing, including after the attached one is deleted, and one per
  // subject: a companion switching meetings keeps this component, and a pending shape must attach to its own meeting.
  const draft = useMemo(
    () => (attached ? undefined : Drawing.make({ canvas: makeCanvas().canvas })),
    [attached, subject],
  );
  const drawing = attached ?? draft;
  const canvas = useResolveRef(drawing?.canvas);

  useEffect(() => {
    if (!draft || !Canvas.isCanvas(canvas)) {
      return;
    }
    const attachOnElement = () => {
      if (!attachedDrafts.has(draft) && hasElement(canvas)) {
        attachedDrafts.add(draft);
        attach(draft);
      }
    };
    // A shape is written to a layout, not to the canvas, so each layout is watched.
    const unsubscribes = canvas.layouts.flatMap((ref) =>
      ref.target ? [Obj.subscribe(ref.target, attachOnElement)] : [],
    );
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [draft, canvas, attach]);

  // The editor keeps its view (camera, snap, guides) by the canvas's URI, which saving the draft qualifies with the
  // space, so the view set while drawing the first shape moves to the saved canvas's.
  const viewState = useManagerOptional();
  const uri = Canvas.isCanvas(canvas) ? Entity.getURI(canvas) : undefined;
  const seen = useRef<{ canvas: Canvas.Canvas; uri: string }>(undefined);
  useEffect(() => {
    if (!Canvas.isCanvas(canvas) || !uri) {
      return;
    }
    const previous = seen.current;
    seen.current = { canvas, uri };
    if (viewState && previous?.canvas === canvas && previous.uri !== uri) {
      viewState.set(canvasViewAspect, uri, viewState.get(canvasViewAspect, previous.uri));
    }
  }, [viewState, canvas, uri]);

  // A meeting whiteboard drawn before this tab was a canvas (a tldraw one) opens in its own variant's article.
  const otherData = useMemo(
    () => (attached && canvas && !Canvas.isCanvas(canvas) ? { subject: attached, attendableId } : undefined),
    [attached, canvas, attendableId],
  );
  if (otherData) {
    return <Surface.Surface type={AppSurface.Article} data={otherData} limit={1} />;
  }

  if (!drawing || !Canvas.isCanvas(canvas)) {
    return null;
  }

  return (
    <CanvasProfileContext.Provider value={WHITEBOARD_PROFILE}>
      <CanvasArticle role={role} attendableId={attendableId} drawing={drawing} canvas={canvas} />
    </CanvasProfileContext.Provider>
  );
};

MeetingWhiteboard.displayName = 'MeetingWhiteboard';
