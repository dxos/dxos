//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { OperationDetail } from './OperationDetail.tsx';

const meta = {
  title: 'ui/react-ui-explorer/OperationDetail',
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
};

/** The checks of the default story, kept out of the sidebar. */
export const Spec: Story = {
  ...Default,
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Answer question')).toBeVisible();
    // The key stays on one line, however narrow the column.
    await expect(getComputedStyle(canvas.getByTestId('operation-detail.key')).whiteSpace).toBe('nowrap');
    // Each word of a type is its own element, so the type is read off the row.
    await expect(canvas.getAllByTestId('schema-fields.field')[0]).toHaveTextContent('Ref<Task>');
  },
};

/** A long type wraps under itself and leaves every field its name. */
export const LongTypes: Story = {
  args: {
    operation: {
      key: 'dxn:org.dxos.operation.assistant.sendMessage',
      name: 'Send message',
      plugin: 'Assistant',
      input: true,
      output: false,
      inputs: [
        { name: 'chat', type: 'Chat', optional: false },
        { name: 'subject', type: 'AnyObject', optional: true },
        { name: 'source', type: '"user" | "synthetic" | "cot" | "version-control"', optional: true },
        { name: 'attachments', type: 'Ref<Document | Sheet | Sketch>[]', optional: true },
      ],
      outputs: [],
      inputType: 'object',
      outputType: 'void',
    },
  },
  decorators: [
    (Story) => (
      <div className='w-80'>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ['chat', 'subject?', 'source?', 'attachments?']) {
      const term = canvas.getByText(name);
      await expect(term).toBeVisible();
      await expect(term.scrollWidth).toBeLessThanOrEqual(term.clientWidth);
    }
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
