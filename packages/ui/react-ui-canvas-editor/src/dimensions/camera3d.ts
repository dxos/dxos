//
// Copyright 2026 DXOS.org
//

import { fitCamera, zoomBy, zoomPercent } from '@dxos/react-ui-canvas/3d';
import { type Scene, bounds3D, findLayout, resolveLayout3D } from '@dxos/scene';

import { type CameraOps } from '../editor/index.ts';

/** The camera bar's maths over the orbit camera: fit the open layout, look at its middle, zoom along the view. */
export const camera3D: CameraOps<Scene.Camera3D> = {
  fit: (camera, document, layout, size) => {
    const record = findLayout(document, layout);
    const elements = record?.dim === '3d' ? resolveLayout3D(document, record) : {};
    return fitCamera(camera, bounds3D(elements), size);
  },
  reset: (authored, document, layout) => {
    const record = findLayout(document, layout);
    const bounds = bounds3D(record?.dim === '3d' ? resolveLayout3D(document, record) : {});
    return bounds.radius > 0 ? { ...authored, target: { ...bounds.center } } : authored;
  },
  zoom: zoomBy,
  percent: zoomPercent,
};
