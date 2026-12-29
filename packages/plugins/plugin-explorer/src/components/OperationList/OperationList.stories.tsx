//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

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
        plugin: 'GitHub',
        input: false,
        output: true,
        inputs: [{ name: 'connection', type: 'Ref<Connection>', optional: false }],
        outputs: [{ name: 'repositories', type: 'Repo[]', optional: false }],
        inputType: 'object',
        outputType: 'object',
      },
      {
        key: 'org.dxos.plugin.github.operation.syncRepository',
        name: 'Sync repository',
        description: 'Copies the issues of a repository into the space.',
        icon: 'ph--arrows-clockwise--regular',
        plugin: 'GitHub',
        input: true,
        output: false,
        inputs: [
          { name: 'repo', type: 'Ref<Repo>', optional: false },
          { name: 'since', type: 'string', optional: true },
        ],
        outputs: [],
        inputType: 'object',
        outputType: 'void',
      },
      {
        key: 'org.dxos.plugin.github.operation.forkRepository',
        name: 'forkRepository',
        input: true,
        output: true,
        inputs: [{ name: 'repo', type: 'Ref<Repo>', optional: false }],
        outputs: [],
        inputType: 'object',
        outputType: 'Repo',
      },
    ],
  },
};

/** The arrow keys move through the rows, Enter describes the one the cursor is on, and Escape puts the description away. */
export const Keyboard: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = await canvas.findAllByTestId('operation-list.item');
    await userEvent.click(first);
    await expect(await canvas.findByTestId('operation-list.detail')).toHaveTextContent('getRepositories');

    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(second).toHaveAttribute('aria-selected', 'true'));
    await expect(canvas.getByTestId('operation-list.detail')).toHaveTextContent('syncRepository');
    await expect(canvas.getByTestId('operation-list.detail')).toHaveTextContent('Ref<Repo>');

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByTestId('operation-list.detail')).toBeNull());
  },
};

export const Empty: Story = {
  args: {
    title: 'repo',
    operations: [],
  },
};
