//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { OperationDetail } from './OperationDetail.tsx';

const meta = {
  title: 'plugins/plugin-explorer/components/OperationDetail',
  component: OperationDetail,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof OperationDetail>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    operation: {
      key: 'dxn:org.dxos.operation.tasks.answerQuestion',
      name: 'Answer question',
      plugin: 'Tasks',
      description: "Answer a question in a task's history.",
      input: true,
      output: false,
      inputs: [
        { name: 'task', type: 'Ref<Task>', optional: false },
        { name: 'question', type: 'string', optional: false },
        { name: 'answer', type: 'string', optional: false },
        { name: 'actor', type: 'object', optional: true },
      ],
      outputs: [{ name: 'accepted', type: 'boolean', optional: false }],
      inputType: 'object',
      outputType: 'object',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Answer question')).toBeVisible();
    // The key stays on one line, however narrow the column.
    await expect(getComputedStyle(canvas.getByTestId('operation-detail.key')).whiteSpace).toBe('nowrap');
    await expect(canvas.getByText('Ref<Task>')).toBeVisible();
  },
};

/** An operation that gives one type of the space and takes nothing, with no plugin or description known. */
export const Bare: Story = {
  args: {
    operation: {
      key: 'dxn:org.example.operation.currentTask',
      name: 'currentTask',
      input: false,
      output: true,
      inputs: [],
      outputs: [],
      inputType: 'void',
      outputType: 'Task',
    },
  },
};
