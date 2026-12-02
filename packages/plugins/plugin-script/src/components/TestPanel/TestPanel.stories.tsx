//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { TestPanel } from './TestPanel.tsx';

const meta = {
  title: 'plugins/plugin-script/components/TestPanel',
  component: TestPanel,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof TestPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    onInvoke: async (input) => ({ echo: input, receivedAt: '2026-12-02T00:00:00.000Z' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const requests = ['hello', "{ message: 'hello' }"];
    for (const [index, request] of requests.entries()) {
      // `userEvent.type` loses the text in the dev storybook iframe (not under vitest); the input is not under test.
      const input = await canvas.findByRole('textbox');
      await fireEvent.change(input, { target: { value: request } });
      await fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => expect(canvas.getAllByTestId('test-panel.response')).toHaveLength(index + 1));
    }
    await expect(canvas.getByText('hello')).toBeVisible();

    for (const response of canvas.getAllByTestId('test-panel.response')) {
      const code = response.querySelector('code');
      await expect(code).not.toBeNull();
      // A bubble narrower than its JSON clips it out of sight.
      await expect(response.getBoundingClientRect().width).toBeGreaterThanOrEqual(code?.scrollWidth ?? Infinity);
    }
  },
};
