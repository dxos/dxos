//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { PlaybackToolbar, ServiceDiscovery, scenario, useReplay } from '../discovery/index.ts';

type ReplayStoryProps = {
  autoplay?: boolean;
  /** Open with this many events already played. */
  cursor?: number;
  speed?: number;
};

const ReplayStory = ({ autoplay, cursor, speed }: ReplayStoryProps) => {
  const { source, status, state } = useReplay(scenario, { autoplay, cursor, speed });
  return (
    <ServiceDiscovery
      state={state}
      toolbar={
        <PlaybackToolbar
          status={status}
          onPlay={() => source.play()}
          onPause={() => source.pause()}
          onStep={() => source.step()}
          onRestart={() => source.restart()}
          onSpeed={(next) => source.setSpeed(next)}
        />
      }
    />
  );
};

const meta: Meta<typeof ReplayStory> = {
  title: 'stories/stories-services/ServiceDiscovery',
  render: (args) => <ReplayStory {...args} />,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A budgeted agent plans a weekend in Victoria, BC across four registries, replayed from a recording: it geocodes with
 * APIs.guru, takes a keyless forecast from the MCP Registry, chooses an Apify scraper by price whose run fails for want of a token,
 * falls back to a free source, and pays $0.06 for a local teaser clip.
 */
export const Default: Story = {
  args: { autoplay: true },
};

/** The end of the session, for screenshots. */
export const Final: Story = {
  args: { autoplay: false, cursor: scenario.length },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('script-s4')).toHaveAttribute('data-status', 'failed');
    await expect((await canvas.findByTestId('budget')).textContent).toContain('$0.06 of $2.00');
  },
};
