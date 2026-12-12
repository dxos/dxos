//
// Copyright 2026 DXOS.org
//

import { createContext } from 'react';

import { type EditorProfile, FULL_PROFILE } from '@dxos/react-ui-canvas-editor';

/** A whiteboard: shapes, links, text and pictures with their look, and none of a diagram's structure (hulls, views). */
export const WHITEBOARD_PROFILE: EditorProfile = {
  tools: [
    'select',
    'hand',
    'node:rect',
    'node:ellipse',
    'node:polygon',
    'node:cloud',
    'node:arrow',
    'link:ortho',
    'node:polyline',
    'node:freehand',
    'node:note',
    'node:icon',
    'node:image',
    'node:card',
    'node:graph',
  ],
  actions: ['copy-image', 'duplicate', 'delete', 'undo', 'redo'],
  inspector: 'card',
  propertyGroup: 'overrides',
};

/** The editor presets a canvas host may ask for. */
export const CANVAS_PROFILES = { full: FULL_PROFILE, whiteboard: WHITEBOARD_PROFILE } as const satisfies Record<
  string,
  EditorProfile
>;

/** How much editor the canvas articles below a host show (one of `CANVAS_PROFILES`). */
export const CanvasProfileContext = createContext<EditorProfile>(FULL_PROFILE);
