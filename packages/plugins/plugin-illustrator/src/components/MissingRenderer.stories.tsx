//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { MissingRenderer } from './MissingRenderer.tsx';

const meta = {
  title: 'plugins/plugin-illustrator/components/MissingRenderer',
  component: MissingRenderer,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: { translations },
} satisfies Meta<typeof MissingRenderer>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { plugin: 'Canvas', onFindPlugin: fn() },
};

/** No plugin here can draw it. */
export const Unknown: Story = {};

export const FindsPlugin: Story = {
  args: { plugin: 'Canvas', onFindPlugin: fn() },
  tags: ['test'],
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Canvas plugin not enabled')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Find plugin' }));
    await expect(args.onFindPlugin).toHaveBeenCalledOnce();
  },
};
