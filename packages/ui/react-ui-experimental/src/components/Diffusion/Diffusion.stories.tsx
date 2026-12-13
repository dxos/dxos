//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { LevaInputs, button, levaStore, useControls } from 'leva';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';

import { log } from '@dxos/log';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type DiffusionPattern, defaultDiffusionOptions, diffusionPatterns } from './diffusion-presets.ts';
import { type DiffusionOptions, type DiffusionScene, type ElevationMap } from './diffusion-scene.ts';
import { Diffusion, type DiffusionProps } from './Diffusion.tsx';
import { MAX_FLIGHTS } from './flight-layer.ts';
import { loadCloudMap, loadElevationMap, loadImagery, loadLandMask, loadLightsMap } from './land-mask.ts';
import { formatZoned, zonedTime } from './solar.ts';

const patternNames: DiffusionPattern[] = ['coral', 'mitosis', 'maze', 'worms', 'holes'];

const toPattern = (name: string): DiffusionPattern => patternNames.find((candidate) => candidate === name) ?? 'coral';

/** Places whose local time the clock is set in, by their time zone. */
const locations: Record<string, string> = {
  'UTC': 'UTC',
  'London': 'Europe/London',
  'Paris': 'Europe/Paris',
  'Moscow': 'Europe/Moscow',
  'Dubai': 'Asia/Dubai',
  'Delhi': 'Asia/Kolkata',
  'Shanghai': 'Asia/Shanghai',
  'Tokyo': 'Asia/Tokyo',
  'Sydney': 'Australia/Sydney',
  'Honolulu': 'Pacific/Honolulu',
  'San Francisco': 'America/Los_Angeles',
  'New York': 'America/New_York',
  'São Paulo': 'America/Sao_Paulo',
  'Johannesburg': 'Africa/Johannesburg',
};

type StoryProps = DiffusionProps & {
  /** Starting Gray-Scott pattern. */
  pattern?: DiffusionPattern;
  /** Masks the globe with an Earth map: land and ocean, with any pattern confined to land. */
  earth?: boolean;
  /** Starting colours and rates, over the defaults. */
  defaults?: Partial<DiffusionOptions>;
  /** Place (a key of `locations`) whose local time `date` and `clock` are read in. */
  location?: string;
  /** Starting date, YYYY-MM-DD, in `location`; today when omitted. */
  date?: string;
  /** Starting time of day, HH:MM, in `location`; now when omitted. */
  clock?: string;
};

/**
 * Loads one of the Earth story's textures while `enabled`, and again each time `attempt` changes, keeping the current
 * texture shown until its replacement arrives. `settled` turns true once a load has finished, failed or not.
 */
const useEarthTexture = (enabled: boolean, load: () => Promise<THREE.Texture>, onLoad?: () => void, attempt = 0) => {
  const [state, setState] = useState<{ texture: THREE.Texture | null; settled: boolean }>({
    texture: null,
    settled: false,
  });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let cancelled = false;
    load().then(
      (result) => {
        if (cancelled) {
          result.dispose();
          return;
        }
        setState({ texture: result, settled: true });
        onLoad?.();
      },
      (error) => {
        if (!cancelled) {
          log.warn('earth texture failed to load', { error });
          setState((previous) => ({ ...previous, settled: true }));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);
  // A replaced texture is disposed here rather than as its successor loads: child effects run first, so by now the
  // scene has switched to the new one and will not bind (and re-upload) the old one again.
  const shown = useRef<THREE.Texture | null>(null);
  useEffect(() => {
    const replaced = shown.current;
    shown.current = state.texture;
    if (replaced && replaced !== state.texture) {
      replaced.dispose();
    }
  }, [state.texture]);
  useEffect(
    () => () => {
      shown.current?.dispose();
      shown.current = null;
    },
    [enabled],
  );
  return state;
};

/** Grid height at ridge detail 1; each step of detail narrows the ridges by that factor. */
const RIDGE_GRID = 256;

const DefaultStory = ({
  pattern = 'coral',
  earth = false,
  defaults: overrides,
  size,
  location = 'UTC',
  date,
  clock,
  ...props
}: StoryProps) => {
  // Each variant keeps its own leva folder, so one story's colours do not carry into another.
  const folder = earth ? 'Earth' : 'Diffusion';
  const defaults = { ...defaultDiffusionOptions, ...overrides };
  const [generation, setGeneration] = useState(0);
  const [cloudAttempt, setCloudAttempt] = useState(0);
  const scene = useRef<DiffusionScene | null>(null);
  const mask = useEarthTexture(earth, loadLandMask, () => setGeneration((value) => value + 1));
  const imagery = useEarthTexture(earth, loadImagery);
  const cloudMap = useEarthTexture(earth, () => loadCloudMap(cloudAttempt > 0), undefined, cloudAttempt);
  const lightsMap = useEarthTexture(earth, loadLightsMap);

  const [elevation, setElevation] = useState<ElevationMap | null>(null);
  // Settled on failure too, so a missing height map shows the globe flat rather than hiding it.
  const [elevationSettled, setElevationSettled] = useState(false);
  useEffect(() => {
    if (!earth) {
      return;
    }
    let map: ElevationMap | undefined;
    let cancelled = false;
    loadElevationMap().then(
      (loaded) => {
        if (cancelled) {
          loaded.texture.dispose();
          return;
        }
        map = loaded;
        setElevation(loaded);
        setElevationSettled(true);
      },
      (error) => {
        if (!cancelled) {
          log.warn('elevation failed to load', { error });
          setElevationSettled(true);
        }
      },
    );
    return () => {
      cancelled = true;
      map?.texture.dispose();
    };
  }, [earth]);

  const grows = () => defaults.grow;
  const started = formatZoned(Date.now(), locations[location] ?? 'UTC');
  // Leva's buttons are built once, so they reach the current setter and location through this ref.
  const setNow = useRef(() => {});
  const [values, set] = useControls(folder, () => ({
    'pattern': { label: 'Pattern', value: pattern, options: patternNames, render: grows },
    'feed': { label: 'Feed', value: diffusionPatterns[pattern].feed, min: 0.01, max: 0.1, step: 0.0005, render: grows },
    'kill': {
      label: 'Kill',
      value: diffusionPatterns[pattern].kill,
      min: 0.04,
      max: 0.075,
      step: 0.0005,
      render: grows,
    },
    'ridge': {
      label: 'Ridge detail',
      value: (size ?? RIDGE_GRID) / RIDGE_GRID,
      min: 1,
      max: 9,
      step: 0.5,
      render: grows,
    },
    'steps': { label: 'Steps / frame', value: defaults.steps, min: 1, max: 48, step: 1, render: grows },
    'location': { label: 'Location', value: location, options: Object.keys(locations) },
    // Typed as strings, or leva reads "17:30" as the number 17 with a ":30" suffix.
    'date': { label: 'Date', value: date ?? started.date, type: LevaInputs.STRING },
    'clock': { label: 'Time', value: clock ?? started.clock, type: LevaInputs.STRING },
    'now': button(() => setNow.current()),
    'timeScale': { label: 'Time scale', value: defaults.timeScale, min: 0, max: 7200, step: 10 },
    'relief': { label: 'Relief', value: defaults.relief, min: 0, max: 20, step: 0.5, render: grows },
    'base': { label: earth ? 'Land' : 'Base', value: defaults.base },
    'color': { label: 'Pattern color', value: defaults.pattern, render: grows },
    'ocean': { label: 'Ocean', value: defaults.ocean, render: () => earth },
    'peak': { label: 'Peak', value: defaults.peak, render: () => earth },
    'imagery': { label: 'True colour', value: defaults.imagery, min: 0, max: 1, step: 0.01, render: () => earth },
    'terrain': { label: 'Terrain', value: defaults.terrain, min: 0, max: 20, step: 0.1, render: () => earth },
    'detail': { label: 'Detail', value: defaults.detail, min: 0, max: 2, step: 0.05, render: () => earth },
    'clouds': { label: 'Clouds', value: defaults.clouds, min: 0, max: 1, step: 0.01, render: () => earth },
    'cloudOpacity': {
      label: 'Cloud opacity',
      value: defaults.cloudOpacity,
      min: 0,
      max: 1,
      step: 0.01,
      render: () => earth,
    },
    'reload clouds': button(() => setCloudAttempt((value) => value + 1), { disabled: !earth }),
    'lights': { label: 'Night lights', value: defaults.lights, min: 0, max: 3, step: 0.05, render: () => earth },
    'lightsColor': { label: 'Lights color', value: defaults.lightsColor, render: () => earth },
    'glow': { label: 'Glow', value: defaults.glow },
    'fog': { label: 'Fog', value: defaults.fog, min: 0, max: 1, step: 0.01 },
    'flights': { label: 'Flights', value: defaults.flights, min: 0, max: MAX_FLIGHTS, step: 1 },
    'flightColor': { label: 'Flight color', value: defaults.flightColor },
    'flightSpeed': { label: 'Flight speed', value: defaults.flightSpeed, min: 0, max: 10, step: 0.1 },
    'reset': button(() => setGeneration((value) => value + 1), { disabled: !defaults.grow }),
    // Copies the camera as a `view` literal, to paste into a story as its starting placement.
    'copy view': button(() => {
      const view = scene.current?.getView();
      if (view) {
        log.info('view', { view });
        void navigator.clipboard.writeText(JSON.stringify(view));
      }
    }),
  }));

  const zone = locations[values.location] ?? 'UTC';
  // The exact instant `now` was pressed, so pressing it again within the same minute still restarts the clock.
  const [pressed, setPressed] = useState<{ time: number; date: string; clock: string; zone: string }>();
  setNow.current = () => {
    const time = Date.now();
    const now = formatZoned(time, zone);
    set({ date: now.date, clock: now.clock });
    setPressed({ time, zone, ...now });
  };

  // A date or time that does not parse while being typed keeps the last one that did.
  const lastTime = useRef(defaults.time);
  const time = useMemo(() => {
    if (pressed && pressed.zone === zone && pressed.date === values.date && pressed.clock === values.clock) {
      lastTime.current = pressed.time;
      return pressed.time;
    }
    const parsed = zonedTime(values.date, values.clock, zone);
    if (Number.isFinite(parsed)) {
      lastTime.current = parsed;
    }
    return lastTime.current;
  }, [values.date, values.clock, zone, pressed]);

  // Choosing a pattern moves the feed/kill sliders to its pair; they stay free to tune afterwards.
  useEffect(() => set(diffusionPatterns[toPattern(values.pattern)]), [values.pattern]);

  // Leva's store outlives a story, so each story writes its own starting pattern rather than inheriting the last one's.
  useEffect(() => levaStore.setValueAtPath(`${folder}.pattern`, pattern, false), [pattern]);
  useEffect(() => levaStore.setValueAtPath(`${folder}.ridge`, (size ?? RIDGE_GRID) / RIDGE_GRID, false), [size]);
  useEffect(() => {
    levaStore.setValueAtPath(`${folder}.location`, location, false);
    const now = formatZoned(Date.now(), locations[location] ?? 'UTC');
    levaStore.setValueAtPath(`${folder}.date`, date ?? now.date, false);
    levaStore.setValueAtPath(`${folder}.clock`, clock ?? now.clock, false);
  }, [location, date, clock]);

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
      time,
      timeScale: values.timeScale,
      relief: values.relief,
      base: values.base,
      pattern: values.color,
      ocean: values.ocean,
      peak: values.peak,
      imagery: values.imagery,
      glow: values.glow,
      fog: values.fog,
      flights: values.flights,
      flightColor: values.flightColor,
      flightSpeed: values.flightSpeed,
      terrain: values.terrain,
      detail: values.detail,
      clouds: values.clouds,
      cloudOpacity: values.cloudOpacity,
      lights: values.lights,
      lightsColor: values.lightsColor,
    }),
    [values, time, defaults.grow],
  );

  return (
    <Diffusion
      {...props}
      size={grid}
      classNames='grow'
      options={options}
      generation={generation}
      mask={mask.texture}
      elevation={elevation}
      imagery={imagery.texture}
      cloudMap={cloudMap.texture}
      lightsMap={lightsMap.texture}
      onScene={(value) => {
        scene.current = value;
      }}
      loading={earth && !(mask.settled && imagery.settled && elevationSettled && cloudMap.settled && lightsMap.settled)}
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
      timeScale: 400,
      base: '#4a8c3e',
      ocean: '#131424',
      glow: '#000000',
      fog: 0,
      flights: 60,
      flightColor: '#16170d',
      flightSpeed: 2,
      peak: '#e8c3a8',
      imagery: 1,
      terrain: 0.5,
      detail: 0.6,
      clouds: 0.5,
      lights: 1,
    },
    // Dusk in Shanghai: the camera sits over 30° N, 115° E, with East Asia's city lights coming on.
    location: 'Shanghai',
    date: '2026-12-13',
    clock: '17:30',
    view: {
      position: [2.922, 2.084, 0.282],
    },
  },
};
