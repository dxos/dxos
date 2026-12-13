//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { button, levaStore, useControls } from 'leva';
import React, { useEffect, useMemo, useState } from 'react';
import type * as THREE from 'three';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type DiffusionPattern, defaultDiffusionOptions, diffusionPatterns } from './diffusion-presets.ts';
import { type DiffusionOptions, type ElevationMap } from './diffusion-scene.ts';
import { Diffusion, type DiffusionProps } from './Diffusion.tsx';
import { loadCloudMap, loadElevationMap, loadImagery, loadLandMask } from './land-mask.ts';
import { MAX_SATELLITES } from './satellite-layer.ts';

const patternNames: DiffusionPattern[] = ['coral', 'mitosis', 'maze', 'worms', 'holes'];

const toPattern = (name: string): DiffusionPattern => patternNames.find((candidate) => candidate === name) ?? 'coral';

type StoryProps = DiffusionProps & {
  /** Starting Gray-Scott pattern. */
  pattern?: DiffusionPattern;
  /** Masks the globe with an Earth map: land and ocean, with any pattern confined to land. */
  earth?: boolean;
  /** Starting colours and rates, over the defaults. */
  defaults?: Partial<DiffusionOptions>;
};

/** Grid height at ridge detail 1; each step of detail narrows the ridges by that factor. */
const RIDGE_GRID = 256;

const DefaultStory = ({ pattern = 'coral', earth = false, defaults: overrides, size, ...props }: StoryProps) => {
  // Each variant keeps its own leva folder, so one story's colours do not carry into another.
  const folder = earth ? 'Earth' : 'Diffusion';
  const defaults = { ...defaultDiffusionOptions, ...overrides };
  const [generation, setGeneration] = useState(0);
  const [mask, setMask] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!earth) {
      return;
    }
    let texture: THREE.Texture | undefined;
    let cancelled = false;
    void loadLandMask().then((loaded) => {
      if (cancelled) {
        loaded.dispose();
        return;
      }
      texture = loaded;
      setMask(loaded);
      setGeneration((value) => value + 1);
    });
    return () => {
      cancelled = true;
      texture?.dispose();
    };
  }, [earth]);

  const [cloudMap, setCloudMap] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!earth) {
      return;
    }
    let texture: THREE.Texture | undefined;
    let cancelled = false;
    void loadCloudMap().then((loaded) => {
      if (cancelled) {
        loaded.dispose();
        return;
      }
      texture = loaded;
      setCloudMap(loaded);
    });
    return () => {
      cancelled = true;
      texture?.dispose();
    };
  }, [earth]);

  const [imagery, setImagery] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!earth) {
      return;
    }
    let texture: THREE.Texture | undefined;
    let cancelled = false;
    void loadImagery().then((loaded) => {
      if (cancelled) {
        loaded.dispose();
        return;
      }
      texture = loaded;
      setImagery(loaded);
    });
    return () => {
      cancelled = true;
      texture?.dispose();
    };
  }, [earth]);

  const [elevation, setElevation] = useState<ElevationMap | null>(null);
  useEffect(() => {
    if (!earth) {
      return;
    }
    let map: ElevationMap | undefined;
    let cancelled = false;
    void loadElevationMap().then((loaded) => {
      if (cancelled) {
        loaded.texture.dispose();
        return;
      }
      map = loaded;
      setElevation(loaded);
    });
    return () => {
      cancelled = true;
      map?.texture.dispose();
    };
  }, [earth]);

  const grows = () => defaults.grow;
  const [values, set] = useControls(folder, () => ({
    pattern: { label: 'Pattern', value: pattern, options: patternNames, render: grows },
    feed: { label: 'Feed', value: diffusionPatterns[pattern].feed, min: 0.01, max: 0.1, step: 0.0005, render: grows },
    kill: { label: 'Kill', value: diffusionPatterns[pattern].kill, min: 0.04, max: 0.075, step: 0.0005, render: grows },
    ridge: {
      label: 'Ridge detail',
      value: (size ?? RIDGE_GRID) / RIDGE_GRID,
      min: 1,
      max: 9,
      step: 0.5,
      render: grows,
    },
    steps: { label: 'Steps / frame', value: defaults.steps, min: 1, max: 48, step: 1, render: grows },
    rotation: { label: 'Rotation', value: defaults.rotation, min: 0, max: 0.2, step: 0.001 },
    relief: { label: 'Relief', value: defaults.relief, min: 0, max: 20, step: 0.5, render: grows },
    base: { label: earth ? 'Land' : 'Base', value: defaults.base },
    color: { label: 'Pattern color', value: defaults.pattern, render: grows },
    ocean: { label: 'Ocean', value: defaults.ocean, render: () => earth },
    peak: { label: 'Peak', value: defaults.peak, render: () => earth },
    imagery: { label: 'True colour', value: defaults.imagery, min: 0, max: 1, step: 0.01, render: () => earth },
    terrain: { label: 'Terrain', value: defaults.terrain, min: 0, max: 20, step: 0.1, render: () => earth },
    detail: { label: 'Detail', value: defaults.detail, min: 0, max: 2, step: 0.05, render: () => earth },
    clouds: { label: 'Clouds', value: defaults.clouds, min: 0, max: 1, step: 0.01, render: () => earth },
    cloudOpacity: {
      label: 'Cloud opacity',
      value: defaults.cloudOpacity,
      min: 0,
      max: 1,
      step: 0.01,
      render: () => earth,
    },
    glow: { label: 'Glow', value: defaults.glow },
    fog: { label: 'Fog', value: defaults.fog, min: 0, max: 1, step: 0.01 },
    satellites: { label: 'Satellites', value: defaults.satellites, min: 0, max: MAX_SATELLITES, step: 1 },
    satelliteColor: { label: 'Satellite color', value: defaults.satelliteColor },
    satelliteSpeed: { label: 'Satellite speed', value: defaults.satelliteSpeed, min: 0, max: 0.2, step: 0.001 },
    reset: button(() => setGeneration((value) => value + 1), { disabled: !defaults.grow }),
  }));

  // Choosing a pattern moves the feed/kill sliders to its pair; they stay free to tune afterwards.
  useEffect(() => set(diffusionPatterns[toPattern(values.pattern)]), [values.pattern]);

  // Leva's store outlives a story, so each story writes its own starting pattern rather than inheriting the last one's.
  useEffect(() => levaStore.setValueAtPath(`${folder}.pattern`, pattern, false), [pattern]);
  useEffect(() => levaStore.setValueAtPath(`${folder}.ridge`, (size ?? RIDGE_GRID) / RIDGE_GRID, false), [size]);

  // The grid is rebuilt on each change of size, so it follows the slider only once dragging pauses.
  const [grid, setGrid] = useState(size ?? RIDGE_GRID);
  useEffect(() => {
    const timeout = setTimeout(() => setGrid(Math.round((values.ridge * RIDGE_GRID) / 2) * 2), 400);
    return () => clearTimeout(timeout);
  }, [values.ridge]);

  const options = useMemo(
    () => ({
      grow: defaults.grow,
      feed: values.feed,
      kill: values.kill,
      steps: values.steps,
      rotation: values.rotation,
      relief: values.relief,
      base: values.base,
      pattern: values.color,
      ocean: values.ocean,
      peak: values.peak,
      imagery: values.imagery,
      glow: values.glow,
      fog: values.fog,
      satellites: values.satellites,
      satelliteColor: values.satelliteColor,
      satelliteSpeed: values.satelliteSpeed,
      terrain: values.terrain,
      detail: values.detail,
      clouds: values.clouds,
      cloudOpacity: values.cloudOpacity,
    }),
    [values, defaults.grow],
  );

  return (
    <Diffusion
      {...props}
      size={grid}
      classNames='grow'
      options={options}
      generation={generation}
      mask={mask}
      elevation={elevation}
      imagery={imagery}
      cloudMap={cloudMap}
    />
  );
};

const meta = {
  title: 'ui/react-ui-experimental/Diffusion',
  component: Diffusion,
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<StoryProps>;

export const Default: Story = {
  args: {
    // Ridge detail 9: a finer grid narrows the ridges, since the pattern's wavelength is fixed in texels.
    size: 2304,
  },
};

export const Mitosis: Story = {
  args: {
    pattern: 'mitosis',
  },
};

export const Maze: Story = {
  args: {
    pattern: 'maze',
  },
};

export const Earth: Story = {
  args: {
    earth: true,
    defaults: {
      grow: false,
      rotation: 0.03,
      base: '#4a8c3e',
      ocean: '#131424',
      glow: '#000000',
      fog: 0,
      satellites: 40,
      satelliteColor: '#1d1a16',
      peak: '#e8c3a8',
      imagery: 1,
      terrain: 0.5,
      detail: 0.6,
      clouds: 0.5,
    },
    // High over the Arctic with the sun behind and to the left, the globe low in frame under a curved horizon.
    view: {
      position: [-2.44, 1.33, 0],
      target: [0.45, 0.84, 0],
    },
  },
};
