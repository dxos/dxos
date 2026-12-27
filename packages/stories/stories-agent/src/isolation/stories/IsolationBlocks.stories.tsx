//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ComponentType } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import {
  ClientFacts,
  ClientTasks,
  DeskProvider,
  type DeskProviderProps,
  Exceptions,
  Inbox,
  KnowledgeFacts,
  MasterTasks,
  Spaces,
} from '../components/index.ts';

type StoryArgs = Pick<DeskProviderProps, 'pace' | 'initial'> & {
  block: ComponentType;
};

const DefaultStory = ({ block: Block, ...props }: StoryArgs) => (
  <DeskProvider {...props}>
    <Block />
  </DeskProvider>
);

const NorthbankFacts = () => <ClientFacts client='northbank' />;
const NorthbankTasks = () => <ClientTasks client='northbank' />;

/** The blocks of the client desk, one at a time. Each story runs the whole desk and shows one part of it. */
const meta = {
  title: 'stories/stories-agent/IsolationBlocks',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  args: { pace: 0, initial: 0, block: Spaces },
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...menuTranslations, ...taskTranslations, ...traceTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const TIMEOUT = { timeout: 30_000 };

/** Four identities and the spaces each is a member of: every agent has its own client's space and Knowledge only. */
export const SpacesAndIdentities: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const spaces = async (list: string) =>
      (await within(await canvas.findByTestId(list, {}, TIMEOUT)).findAllByTestId(`${list}.item`)).length;
    await expect(await spaces('desk.spaces.operator')).toBe(5);
    await expect(await spaces('desk.spaces.northbank')).toBe(2);
    await waitFor(
      () => expect(within(canvas.getByTestId('desk.spaces.northbank')).getByText(/Reader/)).toBeTruthy(),
      TIMEOUT,
    );
  },
};

/** The Desk mailbox. Each email shows the client the rule sent it to, and how far that client's agent has come. */
export const InboxAndRouter: Story = {
  args: { block: Inbox },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('desk.send', {}, TIMEOUT));
    await waitFor(() => expect(canvas.getByText('Northbank · Reply drafted')).toBeTruthy(), TIMEOUT);
  },
};

/** The facts one agent recorded from its client's emails, each with the email it came from. */
export const Facts: Story = { args: { block: NorthbankFacts, initial: 8 } };

/** The general facts in Knowledge, which every agent reads and none may write. */
export const Knowledge: Story = { args: { block: KnowledgeFacts } };

/** One agent's plan: a task for each request, with its steps. */
export const Plan: Story = { args: { block: NorthbankTasks, initial: 8 } };

/** Every client's tasks in one list. Select a task to see its email, its draft and the sources of the draft. */
export const MasterTaskList: Story = {
  args: { block: MasterTasks, initial: 12 },
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByTestId('desk.master', {}, TIMEOUT));
    const tree = await list.findByRole('tree', {}, TIMEOUT);
    // More tasks than fit must scroll inside the panel, not run past its foot.
    await waitFor(() => expect(tree.scrollHeight).toBeGreaterThan(tree.clientHeight), TIMEOUT);
    tree.scrollTo({ top: tree.scrollHeight });
    await waitFor(() => expect(tree.scrollTop).toBeGreaterThan(0), TIMEOUT);
  },
};

/** The operator's queue. Answering an exception takes it off the list, and its agent finishes the task. */
export const ExceptionsInbox: Story = {
  args: { block: Exceptions, initial: 8 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByTestId('desk.exceptions.item', {}, TIMEOUT);
  },
};
