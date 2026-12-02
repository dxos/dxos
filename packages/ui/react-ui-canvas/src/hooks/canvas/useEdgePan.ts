//
// Copyright 2026 DXOS.org
//

import { type MutableRefObject, type RefObject, useCallback, useEffect, useRef } from 'react';

import { type Point } from '@dxos/scene';

import { type CanvasAtoms, type Drag } from '../../engine/index.ts';
import { panBy } from '../../utils/index.ts';
import { type useRegistry } from '../useRegistry.ts';
import { type SceneCamera } from './useSceneCamera.ts';

/** Screen px in from the canvas's edge within which a drag pans the canvas. */
export const EDGE_PAN_ZONE = 48;

/** Screen px a frame the canvas pans at with the pointer on (or past) its edge. */
export const EDGE_PAN_SPEED = 16;

/** Ms over which the pan ramps up once the pointer reaches the zone, so a drag that only passes the edge barely pans. */
export const EDGE_PAN_RAMP_MS = 300;

/** A pressed drag pans at the edge; a pan is the camera itself, and a polyline's next vertex follows an unpressed pointer. */
const PANS: ReadonlySet<Drag['kind']> = new Set<Drag['kind']>([
  'marquee',
  'move',
  'resize',
  'link',
  'create',
  'freehand',
  'vertex',
  'param',
  'point',
  'end',
]);

export type EdgeInput = { clientX: number; clientY: number };

type Rect = { left: number; top: number; width: number; height: number };

/**
 * Screen px a frame the canvas pans toward the edge `point` is near, each axis zero outside the zone and growing
 * with the square of the depth into it (as pragmatic-drag-and-drop's auto-scroll does), to the full speed at the edge.
 */
export const edgeVelocity = (rect: Rect, point: Point): Point => {
  const axis = (value: number, start: number, size: number): number => {
    // A small canvas keeps a middle that does not pan.
    const zone = Math.min(EDGE_PAN_ZONE, size / 4);
    const speed = (inset: number) => EDGE_PAN_SPEED * Math.min(1, (zone - inset) / zone) ** 2;
    const [near, far] = [value - start, start + size - value];
    return near < zone ? -speed(near) : far < zone ? speed(far) : 0;
  };
  return { x: axis(point.x, rect.left, rect.width), y: axis(point.y, rect.top, rect.height) };
};

export type UseEdgePanOptions = {
  rootRef: RefObject<HTMLDivElement | null>;
  registry: ReturnType<typeof useRegistry>;
  atoms: Pick<CanvasAtoms, 'drag' | 'camera'>;
  /** Set once the canvas pans, so the host hears of the camera: a palette drop starts no pointer drag that would. */
  interactedRef: MutableRefObject<boolean>;
  /** Leaves fit mode once the canvas pans, as a wheel pan does, so a resize does not refit over it. */
  exitFit: () => void;
} & Pick<SceneCamera, 'setCamera'>;

type EdgeState = {
  input: EdgeInput;
  /** Re-runs the drag at `input` once the camera has moved under it. */
  refresh: (input: EdgeInput) => void;
  /** When the pointer reached the zone, for the ramp. */
  since?: number;
  frame?: number;
};

/**
 * Pans the canvas while a drag holds the pointer near its edge, a frame at a time, re-running the drag under the
 * still pointer each frame so what it carries goes with the view. `track` is called with each pointer position.
 */
export const useEdgePan = ({ rootRef, registry, atoms, interactedRef, exitFit, setCamera }: UseEdgePanOptions) => {
  const stateRef = useRef<EdgeState>(undefined);

  const stop = useCallback(() => {
    const frame = stateRef.current?.frame;
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
    stateRef.current = undefined;
  }, []);

  const tick = useCallback(
    function tick(time: number) {
      const state = stateRef.current;
      const element = rootRef.current;
      const drag = registry.get(atoms.drag);
      if (!state || !element || !drag || !PANS.has(drag.kind)) {
        stop();
        return;
      }
      const velocity = edgeVelocity(element.getBoundingClientRect(), {
        x: state.input.clientX,
        y: state.input.clientY,
      });
      if (velocity.x === 0 && velocity.y === 0) {
        // Idle until the pointer next moves.
        stateRef.current = { input: state.input, refresh: state.refresh };
        return;
      }
      const since = state.since ?? time;
      const scale = Math.min(1, (time - since) / EDGE_PAN_RAMP_MS) / registry.get(atoms.camera).zoom;
      interactedRef.current = true;
      exitFit();
      setCamera((camera) => panBy(camera, { x: -velocity.x * scale, y: -velocity.y * scale }));
      state.refresh(state.input);
      stateRef.current = { ...state, since, frame: requestAnimationFrame(tick) };
    },
    [rootRef, registry, atoms.drag, atoms.camera, interactedRef, exitFit, setCamera, stop],
  );

  const track = useCallback(
    (input: EdgeInput, refresh: (input: EdgeInput) => void) => {
      const state = stateRef.current;
      stateRef.current = { ...state, input, refresh, frame: state?.frame ?? requestAnimationFrame(tick) };
    },
    [tick],
  );

  useEffect(() => stop, [stop]);

  return { track, stop };
};
