//
// Copyright 2026 DXOS.org
//

import { useMemo, useRef } from 'react';

import { type Bounds, type Scene, type Size, type ViewId } from '@dxos/scene';

import {
  type CameraMotion,
  type CanvasAtoms,
  type CanvasController,
  type CanvasHistory,
  type ControllerGrid,
  type DrawScene,
  type DrawState,
  type LookHandlers,
  type ViewFit,
  createCanvasController,
} from '../../engine/index.ts';
import { type NodeRegistry } from '../../model/index.ts';
import { type useRegistry } from '../useRegistry.ts';

/** What the controller's commands read of the view when they run. */
export type CanvasControllerLive = {
  draw: DrawScene;
  nodeRegistry: NodeRegistry;
  readonly: boolean;
  grid: ControllerGrid;
  viewport: Size;
  inset: number;
  viewScale: (container: ViewId) => Scene.ViewScale;
  frame?: Bounds;
  camera: CameraMotion;
  fit: ViewFit;
  look: LookHandlers;
  history: CanvasHistory;
};

export type UseCanvasControllerOptions = {
  registry: ReturnType<typeof useRegistry>;
  atoms: CanvasAtoms;
  store: DrawState;
  /** The view as this render has it. */
  live: CanvasControllerLive;
};

/** The canvas's controller, made once per canvas: its commands read the view as it is when they run (DESIGN.md §13). */
export const useCanvasController = ({ registry, atoms, store, live }: UseCanvasControllerOptions): CanvasController => {
  const liveRef = useRef(live);
  liveRef.current = live;
  return useMemo(
    () =>
      createCanvasController({
        registry,
        atoms,
        store,
        draw: () => liveRef.current.draw,
        nodeRegistry: () => liveRef.current.nodeRegistry,
        readonly: () => liveRef.current.readonly,
        grid: () => liveRef.current.grid,
        viewport: () => liveRef.current.viewport,
        inset: () => liveRef.current.inset,
        viewScale: () => liveRef.current.viewScale,
        frame: () => liveRef.current.frame,
        camera: () => liveRef.current.camera,
        fit: () => liveRef.current.fit,
        look: () => liveRef.current.look,
        history: () => liveRef.current.history,
      }),
    [registry, atoms, store],
  );
};
