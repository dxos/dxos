//
// Copyright 2026 DXOS.org
//

import React, { type PointerEvent, useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';

import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { useScene } from '../../three/index.ts';
import { defaultDiffusionOptions } from './diffusion-presets.ts';
import {
  type DiffusionOptions,
  type DiffusionScene,
  type DiffusionView,
  type ElevationMap,
  createDiffusionScene,
} from './diffusion-scene.ts';

export type DiffusionProps = Util.ThemedClassName<{
  /** Frames are skipped while false, freezing the simulation. */
  active?: boolean;
  options?: DiffusionOptions;
  /** Texels from pole to pole of the simulation texture; changing it rebuilds the scene. */
  size?: number;
  /** Clears and reseeds the surface whenever it changes. */
  generation?: number;
  /** Equirectangular texture whose red channel marks where the pattern may grow (e.g. land). */
  mask?: THREE.Texture | null;
  /** True-colour image of the land. */
  imagery?: THREE.Texture | null;
  /** Height map lit as relief on land. */
  elevation?: ElevationMap | null;
  /** Starting camera; read once when the scene is built. */
  view?: DiffusionView;
}>;

/**
 * A globe whose surface grows a Gray-Scott reaction-diffusion pattern. Drag to orbit, scroll or pinch to zoom,
 * shift-drag to move the globe, and alt-drag across the surface to drop catalyst.
 */
export const Diffusion = ({
  classNames,
  active = true,
  options = defaultDiffusionOptions,
  size = 256,
  generation = 0,
  mask = null,
  elevation = null,
  imagery = null,
  view,
}: DiffusionProps) => {
  const props = useRef({ options, mask, elevation, imagery });
  props.current = { options, mask, elevation, imagery };
  const sceneRef = useRef<DiffusionScene | null>(null);
  const { ref, ready } = useScene<HTMLDivElement>(
    (context) => {
      const diffusion = createDiffusionScene(context, size, view);
      diffusion.setMask(props.current.mask);
      diffusion.setElevation(props.current.elevation);
      diffusion.setImagery(props.current.imagery);
      sceneRef.current = diffusion;
      return {
        update: (delta) => diffusion.update(delta, props.current.options),
        dispose: () => {
          sceneRef.current = null;
          diffusion.dispose();
        },
      };
    },
    [size],
    { active, distance: 5.5 },
  );

  useEffect(() => {
    sceneRef.current?.setMask(mask);
  }, [mask]);

  useEffect(() => {
    sceneRef.current?.setElevation(elevation);
  }, [elevation]);

  useEffect(() => {
    sceneRef.current?.setImagery(imagery);
  }, [imagery]);

  useEffect(() => {
    if (generation > 0) {
      sceneRef.current?.reset();
    }
  }, [generation]);

  const pointer = useRef(new THREE.Vector2());
  // Runs in the capture phase, before the orbit controls' own listener on the canvas sees the press.
  const handlePointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    sceneRef.current?.setOrbit(!event.altKey);
  }, []);
  const handlePaint = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.buttons === 0 || !event.altKey) {
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    pointer.current.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    sceneRef.current?.paint(pointer.current);
  }, []);
  const handleRelease = useCallback(() => {
    sceneRef.current?.release();
    sceneRef.current?.setOrbit(true);
  }, []);

  return (
    <div
      ref={ref}
      className={mx(
        'relative cursor-grab active:cursor-grabbing touch-none transition-opacity duration-1000 opacity-0',
        ready && 'opacity-100',
        classNames,
      )}
      onPointerDownCapture={handlePointerDown}
      onPointerDown={handlePaint}
      onPointerMove={handlePaint}
      onPointerUp={handleRelease}
      onPointerLeave={handleRelease}
    />
  );
};
