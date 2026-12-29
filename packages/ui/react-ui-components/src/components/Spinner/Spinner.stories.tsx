//
// Copyright 2024 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type FC, useState } from 'react';
import { expect, waitFor } from 'storybook/test';

import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { PulseSpinner } from './PulseSpinner.tsx';
import { ShapeSpinner } from './ShapeSpinner.tsx';
import { type ActivityState, type SpinnerProps } from './Spinner.tsx';

const STATES: ActivityState[] = ['ready', 'thinking', 'alert', 'error'];

type StoryArgs = SpinnerProps & { Spinner: FC<SpinnerProps> };

/** One implementation of the interface, with a button per state. */
const DefaultStory = ({ Spinner, state: initialState, duration }: StoryArgs) => {
  const [state, setState] = useState(initialState);

  return (
    <Layout.Flex column grow>
      <Toolbar.Root>
        {STATES.map((value) => (
          <Button.Root key={value} onClick={() => setState(value)} classNames='capitalize'>
            {value}
          </Button.Root>
        ))}
      </Toolbar.Root>
      <Layout.Flex grow center>
        <Spinner state={state} size={6} duration={duration} />
      </Layout.Flex>
    </Layout.Flex>
  );
};

/** Short enough that a moving shape changes within the sampled frames. */
const CYCLE = 200;

/** How many different poses the element is drawn in over a number of frames; an element at rest has one. */
const countPoses = async (element: Element, frames = 20): Promise<number> => {
  const poses = new Set<string>();
  for (let frame = 0; frame < frames; frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const { transform, scale, rotate, borderRadius } = getComputedStyle(element);
    poses.add([transform, scale, rotate, borderRadius].join());
  }
  return poses.size;
};

const meta = {
  title: 'ui/react-ui-components/Spinner',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The morphing square. */
export const Shape: Story = {
  args: {
    Spinner: ShapeSpinner,
  },
};

/** Ready and, after its jolt, error stay still, so an idle page draws no frames for them. */
export const ShapeAtRest: Story = {
  args: {
    Spinner: ShapeSpinner,
    state: 'ready',
    duration: CYCLE,
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const shape = await waitFor(() => {
      const element = canvasElement.querySelector('.cursor-pointer.shrink-0');
      if (!element) {
        throw new Error('no spinner');
      }
      return element;
    });

    await expect(await countPoses(shape)).toBe(1);
    await userEvent.click(canvas.getByRole('button', { name: 'thinking' }));
    await expect(await countPoses(shape)).toBeGreaterThan(1);
    await userEvent.click(canvas.getByRole('button', { name: 'error' }));
    await Promise.all(shape.getAnimations().map((animation) => animation.finished));
    await expect(await countPoses(shape)).toBe(1);
  },
};

/** The dot matrix; its alert state is a heartbeat. */
export const Pulse: Story = {
  args: {
    Spinner: PulseSpinner,
  },
};
