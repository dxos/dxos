//
// Copyright 2026 DXOS.org
//

import { type Camera, NOMINAL_ZOOM, boundsCenter, fitBounds, zoomAt } from '@dxos/react-ui-canvas';
import { type Scene, bounds2D, findLayout, resolveLayout2D } from '@dxos/scene';

import { type CameraOps } from '../editor/index.ts';

/** The box round the open layout's placed elements; zero-sized when it has none. */
const layoutBounds = (document: Scene.SceneDocument, layout: string) => {
  const record = findLayout(document, layout);
  return bounds2D(record?.dim === '2d' ? resolveLayout2D(document, record) : {});
};

const isEmpty = (bounds: { width: number; height: number }) => bounds.width <= 0 && bounds.height <= 0;

/**
 * The camera bar's maths over the 2D camera, the counterpart of `camera3D`: fit the open layout, centre it at the authored
 * zoom, zoom about the viewport's centre. The engine runs its own animated fit; these are the same moves as values.
 */
export const camera2D: CameraOps<Camera> = {
  // Never past true size, as the engine's own fit.
  fit: (camera, document, layout, size) => {
    const bounds = layoutBounds(document, layout);
    return isEmpty(bounds) ? camera : fitBounds(bounds, size, 0, NOMINAL_ZOOM);
  },
  reset: (authored, document, layout, size) => {
    const bounds = layoutBounds(document, layout);
    if (isEmpty(bounds)) {
      return authored;
    }
    const centre = boundsCenter(bounds);
    return {
      zoom: authored.zoom,
      x: size.width / (2 * authored.zoom) - centre.x,
      y: size.height / (2 * authored.zoom) - centre.y,
    };
  },
  // Below 1 is closer: a 2D camera's zoom is its magnification, so it divides.
  zoom: (camera, factor, size) => zoomAt(camera, { x: size.width / 2, y: size.height / 2 }, camera.zoom / factor),
  percent: (camera, authored) => Math.round((camera.zoom / authored.zoom) * 100),
};
