//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { button, levaStore, useControls } from 'leva';
import React, { useEffect, useMemo, useState } from 'react';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type DiffusionPattern, defaultDiffusionOptions, diffusionPatterns } from './diffusion-presets.ts';
import { Diffusion, type DiffusionProps } from './Diffusion.tsx';

const FOLDER = 'Diffusion';

const patternNames: DiffusionPattern[] = ['coral', 'mitosis', 'maze', 'worms', 'holes'];

const toPattern = (name: string): DiffusionPattern => patternNames.find((candidate) => candidate === name) ?? 'coral';

type StoryProps = DiffusionProps & {
  /** Starting Gray-Scott pattern. */
  pattern?: DiffusionPattern;
};

const DefaultStory = ({ pattern = 'coral', ...props }: StoryProps) => {
  const [generation, setGeneration] = useState(0);
  const [values, set] = useControls(FOLDER, () => ({
    pattern: { label: 'Pattern', value: pattern, options: patternNames },
    feed: { label: 'Feed', value: diffusionPatterns[pattern].feed, min: 0.01, max: 0.1, step: 0.0005 },
    kill: { label: 'Kill', value: diffusionPatterns[pattern].kill, min: 0.04, max: 0.075, step: 0.0005 },
    steps: { label: 'Steps / frame', value: defaultDiffusionOptions.steps, min: 1, max: 48, step: 1 },
    rotation: { label: 'Rotation', value: defaultDiffusionOptions.rotation, min: 0, max: 1, step: 0.01 },
    relief: { label: 'Relief', value: defaultDiffusionOptions.relief, min: 0, max: 20, step: 0.5 },
    base: { label: 'Base', value: defaultDiffusionOptions.base },
    color: { label: 'Pattern color', value: defaultDiffusionOptions.pattern },
    glow: { label: 'Glow', value: defaultDiffusionOptions.glow },
    reset: button(() => setGeneration((value) => value + 1)),
  }));

  // Choosing a pattern moves the feed/kill sliders to its pair; they stay free to tune afterwards.
  useEffect(() => set(diffusionPatterns[toPattern(values.pattern)]), [values.pattern]);

  // Leva's store outlives a story, so each story writes its own starting pattern rather than inheriting the last one's.
  useEffect(() => levaStore.setValueAtPath(`${FOLDER}.pattern`, pattern, false), [pattern]);

  const options = useMemo(
    () => ({
      feed: values.feed,
      kill: values.kill,
      steps: values.steps,
      rotation: values.rotation,
      relief: values.relief,
      base: values.base,
      pattern: values.color,
      glow: values.glow,
    }),
    [values],
  );

  return <Diffusion {...props} classNames='grow' options={options} generation={generation} />;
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

export const Default: Story = {};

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
