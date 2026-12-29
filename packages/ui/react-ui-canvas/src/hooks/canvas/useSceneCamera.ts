//
// Copyright 2026 DXOS.org
//

import { useCallback, useEffect, useRef, useState } from 'react';

import { type ElementId, type Size } from '@dxos/scene';

import { type CanvasAtoms } from '../../engine/index.ts';
import { type Camera } from '../../model/index.ts';
import { type CameraAnimation, type CameraPath, animateCamera } from '../../utils/index.ts';
import { type useRegistry } from '../useRegistry.ts';

/** Quiet time after the last wheel step before the canvas takes pointer events again. */
const NAVIGATION_SETTLE_MS = 150;

export type SceneCamera = {
  /** Write the camera, from a value or from its predecessor. */
  setCamera: (next: Camera | ((camera: Camera) => Camera)) => void;
  /** Animate to `target`, calling `done` when the last frame lands; `duration` fixes its length in ms, `path` its way. */
  animateTo: (target: Camera, done?: () => void, duration?: number, path?: CameraPath) => void;
  /** Abandon an animation in flight, leaving the camera where it reached. */
  cancelAnimation: () => void;
  /** The camera is moving on its own, so the canvas ignores the pointer. */
  navigating: boolean;
  /** The same, read at call time: a handler closes over the render's value, which is a frame behind. */
  isNavigating: () => boolean;
  /** Whether an animation is in flight, read at call time for the same reason. */
  isAnimating: () => boolean;
  /** Where the camera is headed: an animation's target while one is in flight, else the camera itself. */
  cameraTarget: () => Camera;
  setNavigation: (active: boolean) => void;
  /** Navigation that ends on its own: active until no further step arrives for a beat. */
  touchNavigation: () => void;
  /** The portal a drill-in is zooming into, while it is. */
  opening: ElementId | undefined;
  setOpening: (id: ElementId | undefined) => void;
};

/**
 * The camera and the animations that move it. While the camera moves on its own — a wheel zoom, a pan,
 * a drill-in — the canvas ignores the pointer: nothing under it is where it will be, so hover and
 * presses would land on passing content.
 */
export const useSceneCamera = (
  registry: ReturnType<typeof useRegistry>,
  atoms: CanvasAtoms,
  viewport: Size,
): SceneCamera => {
  const setCamera = useCallback(
    (next: Camera | ((camera: Camera) => Camera)) => {
      registry.set(atoms.camera, typeof next === 'function' ? next(registry.get(atoms.camera)) : next);
    },
    [registry, atoms.camera],
  );

  // Cleared as well as called: a cancelled frame never runs the completion callback that would.
  const animationRef = useRef<CameraAnimation>(undefined);
  const targetRef = useRef<Camera>(undefined);
  const [opening, setOpening] = useState<ElementId>();
  const [navigating, setNavigating] = useState(false);
  const navigatingRef = useRef(false);
  const settleRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const setNavigation = useCallback(
    (active: boolean) => {
      clearTimeout(settleRef.current);
      settleRef.current = undefined;
      if (navigatingRef.current !== active) {
        navigatingRef.current = active;
        setNavigating(active);
        if (active) {
          registry.set(atoms.hover, undefined);
        }
      }
    },
    [registry, atoms.hover],
  );

  const touchNavigation = useCallback(() => {
    setNavigation(true);
    settleRef.current = setTimeout(() => setNavigation(false), NAVIGATION_SETTLE_MS);
  }, [setNavigation]);
  useEffect(() => () => clearTimeout(settleRef.current), []);

  const cancelAnimation = useCallback(() => {
    if (animationRef.current) {
      animationRef.current.cancel();
      animationRef.current = undefined;
      targetRef.current = undefined;
      setNavigation(false);
    }
    setOpening(undefined);
  }, [setNavigation]);

  const animateTo = useCallback(
    (target: Camera, done?: () => void, duration?: number, path?: CameraPath) => {
      // A move already under way hands on its speed, so a retarget carries on rather than starting over.
      const velocity = animationRef.current?.velocity();
      cancelAnimation();
      setNavigation(true);
      targetRef.current = target;
      animationRef.current = animateCamera(
        registry.get(atoms.camera),
        target,
        viewport,
        setCamera,
        () => {
          animationRef.current = undefined;
          targetRef.current = undefined;
          setNavigation(false);
          done?.();
        },
        duration,
        velocity,
        path,
      );
    },
    [registry, atoms.camera, viewport, setCamera, cancelAnimation, setNavigation],
  );

  const isNavigating = useCallback(() => navigatingRef.current, []);
  const isAnimating = useCallback(() => animationRef.current !== undefined, []);
  const cameraTarget = useCallback(() => targetRef.current ?? registry.get(atoms.camera), [registry, atoms.camera]);

  return {
    setCamera,
    animateTo,
    cancelAnimation,
    navigating,
    isNavigating,
    isAnimating,
    cameraTarget,
    setNavigation,
    touchNavigation,
    opening,
    setOpening,
  };
};
