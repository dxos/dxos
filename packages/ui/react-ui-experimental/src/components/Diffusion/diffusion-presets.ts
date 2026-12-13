//
// Copyright 2026 DXOS.org
//

import { type DiffusionOptions } from './diffusion-scene.ts';

/** Feed/kill pairs from Pearson's map of Gray-Scott patterns. */
export const diffusionPatterns = {
  coral: { feed: 0.0545, kill: 0.062 },
  mitosis: { feed: 0.0367, kill: 0.0649 },
  maze: { feed: 0.029, kill: 0.057 },
  worms: { feed: 0.078, kill: 0.061 },
  holes: { feed: 0.039, kill: 0.058 },
} satisfies Record<string, Pick<DiffusionOptions, 'feed' | 'kill'>>;

export type DiffusionPattern = keyof typeof diffusionPatterns;

export const defaultDiffusionOptions: DiffusionOptions = {
  grow: true,
  ...diffusionPatterns.coral,
  steps: 16,
  // The moment the module loads; a fixed value would leave every globe lit for the same date.
  time: Date.now(),
  timeScale: 240,
  relief: 6,
  base: '#0a1630',
  pattern: '#f2c46d',
  ocean: '#0a1630',
  peak: '#f2e6d8',
  imagery: 0,
  glow: '#3b82f6',
  fog: 0.35,
  flights: 0,
  flightColor: '#ffffff',
  flightSpeed: 1,
  terrain: 0,
  detail: 0,
  clouds: 0,
  cloudOpacity: 0.8,
  lights: 0,
  lightsColor: '#ffc46b',
  location: null,
  pin: false,
};
