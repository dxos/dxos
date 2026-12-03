//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { ServiceGraphView } from './ServiceGraphView.tsx';
import { SERVICES } from './testing.ts';

const meta = {
  title: 'plugins/plugin-devtools/components/ServiceGraph',
  component: ServiceGraphView,
  decorators: [withTheme()],
  parameters: { layout: 'fullscreen' },
  args: { hostId: 'local', services: SERVICES },
} satisfies Meta<typeof ServiceGraphView>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Narrow, as in the deck companion: the selected provider's card sits under the graph. */
export const Default: Story = {
  decorators: [withLayout({ layout: 'column', classNames: 'w-(--dx-r1-size)' })],
};

/** As the devtools article draws it: the card beside the graph. */
export const Article: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { orientation: 'horizontal' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('service-graph')).toBeInTheDocument();
    const label = await canvas.findByText('detector');
    await userEvent.click(label);
    await expect(await canvas.findByTestId('service-graph.selection')).toBeInTheDocument();
  },
};
