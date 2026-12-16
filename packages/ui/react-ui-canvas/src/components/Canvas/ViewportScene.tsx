//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type ReactNode, useMemo } from 'react';

import { frameTimeAttribute } from '@dxos/animation';
import { type Bounds, type ElementId, MAJOR_GRID_RATIO } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { isMoving } from '../../engine/index.ts';
import { PREVIEW_NODE_ID, useRegistry } from '../../hooks/index.ts';
import { type Camera } from '../../model/index.ts';
import { MIN_ZOOM, cameraTransform, visibleView } from '../../utils/index.ts';
import { ControlFrame } from '../ControlFrame/index.ts';
import { LatticeGrid } from '../LatticeGrid/index.ts';
import { SceneLayer } from '../SceneLayer/index.ts';
import {
  useCanvasEditing,
  useCanvasGesture,
  useCanvasSelection,
  useCanvasServices,
  useCanvasTime,
  useCanvasTools,
} from './CanvasContext.ts';

export type ViewportSceneProps = {
  camera: Camera;
  /** The stretch of the scene in view, which a lattice scene's cells cover. */
  latticeBounds: Bounds;
  /** The portal filling most of the view, and how far the rest of the layer has faded around it. */
  focus: { id: ElementId; opacity: number } | undefined;
  /** Nested levels below the root that may mount live. */
  liveDepth: number;
  /** Extra layers drawn in scene coordinates under the camera, above the scene. */
  overlay?: ReactNode;
};

/** The scene under the camera: the lattice, the layer and the control frame, sampled at the clock's time. */
export const ViewportScene = ({ camera, latticeBounds, focus, liveDepth, overlay }: ViewportSceneProps) => {
  const { atoms, store, capabilities, readonly, draw, nodeRegistry, grid } = useCanvasServices('Canvas.Viewport');
  const {
    displayScene,
    blocked,
    measured,
    createFrame,
    landing,
    dropHull,
    landedScene,
    handlers,
    opening,
    onHandlePointerDown,
    onPortPointerDown,
    onEndPointerDown,
    onPointPointerDown,
    onMidpointPointerDown,
    onPointContextMenu,
    onEndContextMenu,
    onVertexPointerDown,
    onParamPointerDown,
    onVertexMidpointPointerDown,
    onBendPointerDown,
  } = useCanvasGesture('Canvas.Viewport');
  const registry = useRegistry();
  const tools = useCanvasTools('Canvas.Viewport');
  const selectionAspect = useCanvasSelection('Canvas.Viewport');
  const editingAspect = useCanvasEditing('Canvas.Viewport');
  const timeAspect = useCanvasTime('Canvas.Viewport');
  const guides = useAtomValue(tools.atoms.guides);
  const debug = useAtomValue(tools.atoms.debug);
  const selection = useAtomValue(selectionAspect.atoms.selection);
  const hover = useAtomValue(selectionAspect.atoms.hover);
  const linkHover = useAtomValue(selectionAspect.atoms.linkHover);
  const selectedPoint = useAtomValue(selectionAspect.atoms.point);
  const editing = useAtomValue(editingAspect.atoms.editing);
  const active = useAtomValue(editingAspect.atoms.active);
  const time = useAtomValue(timeAspect.atoms.time);
  const drag = useAtomValue(atoms.drag);
  const inside = useAtomValue(atoms.inside);
  const cut = useAtomValue(atoms.cut);
  const { generated } = timeAspect;
  // Inside an Object the drawing around it goes back: what the scene holds that is not one of its parts. The parts
  // are the elements the composite contributes, which the draw scene has already put in place of the Instance.
  const faded = useMemo(() => {
    if (!inside) {
      return undefined;
    }
    const composite = registry.get(store.views)[inside.composite];
    if (!composite) {
      return undefined;
    }
    const parts = new Set<string>([...Object.keys(composite.nodes), ...Object.keys(composite.links)]);
    return new Set(
      [...Object.keys(displayScene.nodes), ...Object.keys(displayScene.links)].filter((id) => !parts.has(id)),
    );
  }, [inside, displayScene, registry, store]);

  /** One screen pixel in scene units, for chrome that should not grow with the camera. */
  const frameUnit = 1 / Math.max(camera.zoom, MIN_ZOOM);
  // Handles and ports belong to what is drawn: a hidden layer's elements show none.
  const shownScene = useMemo(() => visibleView(displayScene), [displayScene]);
  const shownLanded = useMemo(() => landedScene && visibleView(landedScene), [landedScene]);

  return (
    <div
      // Keyed on the cuts, so a long jump remounts the scene and it fades in rather than appearing at once.
      key={cut}
      className={mx('absolute pointer-events-none', !measured && 'invisible', cut > 0 && 'animate-fade-in')}
      style={{ transform: cameraTransform(camera), transformOrigin: '0 0' }}
      // The time the scene below was sampled at, committed with it: a frame renderer waits until it matches.
      data-frame-time={frameTimeAttribute(time)}
    >
      {/* A lattice scene shows its cells: the places a shape may land, separated by the gutters. */}
      {guides && !readonly && draw.lattice && (
        <LatticeGrid spec={draw.lattice} bounds={latticeBounds} unit={frameUnit} />
      )}
      <div className='pointer-events-auto'>
        <SceneLayer
          lists={store}
          scene={displayScene}
          registry={nodeRegistry}
          zoom={camera.zoom}
          depth={0}
          liveDepth={liveDepth}
          selected={selection}
          plain={isMoving(drag)}
          landed={isMoving(drag) ? landedScene : undefined}
          hover={hover}
          hoveredLink={linkHover}
          opening={opening}
          focus={focus}
          faded={faded}
          editing={editing?.kind === 'label' ? editing : undefined}
          dimmed={editing?.kind === 'vertices' ? editing.id : undefined}
          active={active}
          ghost={drag?.kind === 'create' ? PREVIEW_NODE_ID : undefined}
          debug={debug}
          handlers={handlers}
          // Routes follow the gutters in lattice mode, whether or not snap is on.
          lattice={draw.lattice}
          cell={grid * MAJOR_GRID_RATIO}
          generated={generated}
        />
      </div>
      {/* Read-only, nothing is edited, so no selection frame, handle or port is drawn. */}
      {!readonly && (
        <ControlFrame
          scene={shownScene}
          registry={nodeRegistry}
          selection={selection}
          hover={hover}
          hoveredLink={drag ? undefined : linkHover}
          onLinkHover={handlers.onLinkHover}
          selectedPoint={selectedPoint}
          zoom={camera.zoom}
          drag={drag}
          capabilities={capabilities}
          createFrame={createFrame}
          landing={landing}
          dropHull={dropHull}
          landed={dropHull ? shownLanded : undefined}
          blocked={blocked}
          lattice={draw.lattice}
          grid={grid}
          onHandlePointerDown={onHandlePointerDown}
          onPortPointerDown={onPortPointerDown}
          onEndPointerDown={onEndPointerDown}
          onPointPointerDown={onPointPointerDown}
          onMidpointPointerDown={onMidpointPointerDown}
          onPointContextMenu={onPointContextMenu}
          onEndContextMenu={onEndContextMenu}
          vertexEditing={editing?.kind === 'vertices' ? editing : undefined}
          onVertexPointerDown={onVertexPointerDown}
          onParamPointerDown={onParamPointerDown}
          onVertexMidpointPointerDown={onVertexMidpointPointerDown}
          onBendPointerDown={onBendPointerDown}
        />
      )}
      {overlay}
    </div>
  );
};
