//
// Copyright 2026 DXOS.org
//

import React, { type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  /** Cloud image (brighter is cloudier) drawn in place of procedural clouds. */
  cloudMap?: THREE.Texture | null;
  /** Night-lights image shown on the night side. */
  lightsMap?: THREE.Texture | null;
  /** Height map lit as relief on land. */
  elevation?: ElevationMap | null;
  /** Starting camera; read once when the scene is built. */
  view?: DiffusionView;
  /** Called with the scene once it is built, and with `null` when it is torn down. */
  onScene?: (scene: DiffusionScene | null) => void;
  /** Keeps the globe hidden while its maps load; it fades in once this is false, and stays shown after. */
  loading?: boolean;
}>;

/**
 * A globe whose surface grows a Gray-Scott reaction-diffusion pattern. Drag to orbit, scroll or pinch to zoom,
 * shift-drag (or right-drag) to move the globe on screen, and alt-drag across the surface to drop catalyst.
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
  cloudMap = null,
  lightsMap = null,
  view,
  loading = false,
  onScene,
}: DiffusionProps) => {
  // Latched, so a map reloaded later (another story's options, a size change) does not blank the globe again.
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!loading) {
      setRevealed(true);
    }
  }, [loading]);

  // The animation loop reads these outside React, so they are published only once React commits them.
  const props = useRef({ options, mask, elevation, imagery, cloudMap, lightsMap, onScene });
  useLayoutEffect(() => {
    props.current = { options, mask, elevation, imagery, cloudMap, lightsMap, onScene };
  });
  const sceneRef = useRef<DiffusionScene | null>(null);
  const { ref, ready } = useScene<HTMLDivElement>(
    (context) => {
      const diffusion = createDiffusionScene(context, size, view);
      diffusion.setMask(props.current.mask);
      diffusion.setElevation(props.current.elevation);
      diffusion.setImagery(props.current.imagery);
      diffusion.setCloudMap(props.current.cloudMap);
      diffusion.setLightsMap(props.current.lightsMap);
      sceneRef.current = diffusion;
      props.current.onScene?.(diffusion);
      return {
        update: (delta) => diffusion.update(delta, props.current.options),
        dispose: () => {
          sceneRef.current = null;
          props.current.onScene?.(null);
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
    sceneRef.current?.setCloudMap(cloudMap);
  }, [cloudMap]);

  useEffect(() => {
    sceneRef.current?.setLightsMap(lightsMap);
  }, [lightsMap]);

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
      // Letting go of Alt mid-drag must stop the brush, or it keeps dropping catalyst where it last painted.
      if (!event.altKey) {
        sceneRef.current?.release();
      }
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
        ready && revealed && 'opacity-100',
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
