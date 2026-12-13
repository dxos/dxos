//
// Copyright 2026 DXOS.org
//

import React, { type PointerEvent, useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';

import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { useScene } from '../../three/index.ts';
import { defaultDiffusionOptions } from './diffusion-presets.ts';
import { type DiffusionOptions, type DiffusionScene, createDiffusionScene } from './diffusion-scene.ts';

export type DiffusionProps = Util.ThemedClassName<{
  /** Frames are skipped while false, freezing the simulation. */
  active?: boolean;
  options?: DiffusionOptions;
  /** Texels from pole to pole of the simulation texture; changing it rebuilds the scene. */
  size?: number;
  /** Clears and reseeds the surface whenever it changes. */
  generation?: number;
}>;

/** A globe whose surface grows a Gray-Scott reaction-diffusion pattern; drag across it to drop catalyst. */
export const Diffusion = ({
  classNames,
  active = true,
  options = defaultDiffusionOptions,
  size = 256,
  generation = 0,
}: DiffusionProps) => {
  const props = useRef({ options });
  props.current = { options };
  const sceneRef = useRef<DiffusionScene | null>(null);
  const { ref, ready } = useScene<HTMLDivElement>(
    (context) => {
      const diffusion = createDiffusionScene(context, size);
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
    if (generation > 0) {
      sceneRef.current?.reset();
    }
  }, [generation]);

  const pointer = useRef(new THREE.Vector2());
  const handlePaint = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.buttons === 0) {
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    pointer.current.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    sceneRef.current?.paint(pointer.current);
  }, []);
  const handleRelease = useCallback(() => sceneRef.current?.release(), []);

  return (
    <div
      ref={ref}
      className={mx(
        'relative cursor-crosshair touch-none transition-opacity duration-1000 opacity-0',
        ready && 'opacity-100',
        classNames,
      )}
      onPointerDown={handlePaint}
      onPointerMove={handlePaint}
      onPointerUp={handleRelease}
      onPointerLeave={handleRelease}
    />
  );
};
