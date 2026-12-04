//
// Copyright 2026 DXOS.org
//

import { type ReadWorldObject, type Scene, SvgFile } from '@dxos/diagram';
import { gridPitch, viewWorld } from '@dxos/react-ui-canvas';
import { canvasRecordOf, isNodeRecord, readViews } from '@dxos/react-ui-canvas/headless';
import { fromEcho } from '@dxos/scene';

import { type Canvas } from '#types';

import { CanvasLayoutBuilder, readCanvasContent } from './canvas-content.ts';
import { openScene } from './canvas-document.ts';

/** The diagram a canvas's open Layout2D draws, as the command protocol's world objects. */
export const canvasWorld = (canvas: Canvas.Canvas): ReadWorldObject[] => CanvasLayoutBuilder.read(canvas).scene.objects;

/** The open view as it draws on screen, each node under the DSL object it was drawn as. */
const openViewWorld = (canvas: Canvas.Canvas): Scene.WorldObject[] => {
  const scene = openScene(canvas);
  const content = readCanvasContent(canvas);
  const root = canvasRecordOf(content)?.root;
  const views = readViews(content);
  const view = root === undefined ? undefined : views[root];
  if (!scene || !view) {
    return [];
  }

  const layout = fromEcho(scene).layouts.find(({ id }) => id === root);
  const dsl = new Map(
    Object.values(content).flatMap((record) =>
      isNodeRecord(record) && record.dsl ? [[record.node.id, record.dsl] as const] : [],
    ),
  );
  return viewWorld(view, {
    ...(layout?.dim === '2d' ? { lattice: layout.lattice, grid: gridPitch(layout) } : {}),
    lists: views,
    dsl: (id) => dsl.get(id),
  });
};

/** A canvas's open Layout2D as an SVG file, drawn by the diagram renderer every other drawing format exports through. */
export const canvasSvg = (canvas: Canvas.Canvas): string => SvgFile.toSvgFile(openViewWorld(canvas));
