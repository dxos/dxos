//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { OperationList } from './OperationList.tsx';

const meta = {
  title: 'plugins/plugin-explorer/components/OperationList',
  component: OperationList,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof OperationList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: 'repo',
    operations: [
      {
        key: 'org.dxos.plugin.github.operation.getRepositories',
        name: 'Get repositories',
        description: 'Lists the repositories a connection can reach.',
        input: false,
        output: true,
      },
      {
        key: 'org.dxos.plugin.github.operation.syncRepository',
        name: 'Sync repository',
        description: 'Copies the issues of a repository into the space.',
        icon: 'ph--arrows-clockwise--regular',
        input: true,
        output: false,
      },
      { key: 'org.dxos.plugin.github.operation.forkRepository', name: 'forkRepository', input: true, output: true },
    ],
  },
};

export const Empty: Story = {
  args: {
    title: 'repo',
    operations: [],
  },
};
