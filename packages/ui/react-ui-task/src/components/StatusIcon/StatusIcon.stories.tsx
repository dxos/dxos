//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Task } from '@dxos/types';

import { StatusIcon } from './StatusIcon.tsx';

/** Every status, one row while an agent is at work on the item and one while none is. */
const DefaultStory = () => (
  <table>
    <tbody>
      {[true, false].map((working) => (
        <tr key={String(working)} data-working={working}>
          {Task.StatusOptions.map(({ id }) => (
            <td key={id} data-status={id} className='p-1'>
              <StatusIcon status={id} working={working} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

const meta = {
  title: 'ui/react-ui-task/StatusIcon',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Only `started` spins, and only while an agent is at work; without one it is an hourglass. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const spinning = [...canvasElement.querySelectorAll('[data-spin]')].map((icon) => [
      icon.closest('[data-working]')?.getAttribute('data-working'),
      icon.closest('[data-status]')?.getAttribute('data-status'),
    ]);
    await expect(spinning).toEqual([['true', 'started']]);
    await expect(
      canvasElement.querySelector(
        '[data-working="false"] [data-status="started"] [data-icon="ph--hourglass--regular"]',
      ),
    ).toBeTruthy();
  },
};
