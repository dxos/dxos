//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { makeCallState, makeUser, withCallManager } from '../../testing/index.ts';
import { CallDebugPanel, type CallDebugPanelProps } from './CallDebugPanel.tsx';

const state = makeCallState(makeUser('self', 'Alice'), [
  makeUser('self', 'Alice'),
  makeUser('bob', 'Bob', { raisedHand: true }),
]);

const DefaultStory = (props: CallDebugPanelProps) => (
  <div className='p-4'>
    <CallDebugPanel {...props} />
  </div>
);

const meta = {
  title: 'plugins/plugin-calls/containers/CallDebugPanel',
  render: DefaultStory,
  decorators: [withTheme(), withCallManager(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { state },
};

export const Empty: Story = {};
