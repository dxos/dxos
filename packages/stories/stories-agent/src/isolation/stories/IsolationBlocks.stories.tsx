//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ComponentType, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations as inboxTranslations } from '@dxos/plugin-inbox/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import * as Splitter from '@dxos/react-ui/Splitter';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import {
  Analyst,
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

const InboxOnly = () => <Inbox />;
const NorthbankFacts = () => <ClientFacts client='northbank' />;
const NorthbankTasks = () => <ClientTasks client='northbank' />;

const InboxAndTasks = () => {
  const [message, setMessage] = useState<string>();
  return (
    <Splitter.Root orientation='horizontal' defaultSize={24} resizable minSize={16} classNames='dx-fill'>
      <Splitter.Panel position='start'>
        <Inbox selected={message} onSelect={(id) => setMessage(id || undefined)} />
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <MasterTasks message={message} onClear={() => setMessage(undefined)} />
      </Splitter.Panel>
    </Splitter.Root>
  );
};

/** The blocks of the client desk, one at a time. Each story runs the whole desk and shows one part of it. */
const meta = {
  title: 'stories/stories-agent/IsolationBlocks',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  args: { pace: 0, initial: 0, block: Spaces },
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...inboxTranslations, ...menuTranslations, ...taskTranslations, ...traceTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const TIMEOUT = { timeout: 30_000 };

/** Five identities and the spaces each is a member of: an agent has its own client's space, Knowledge and its requests. */
export const SpacesAndIdentities: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const spaces = async (list: string) =>
      (await within(await canvas.findByTestId(list, {}, TIMEOUT)).findAllByTestId(`${list}.item`)).length;
    await expect(await spaces('desk.spaces.operator')).toBe(9);
    await expect(await spaces('desk.spaces.northbank')).toBe(3);
    await expect(await spaces('desk.spaces.analyst')).toBe(4);
    await waitFor(
      () => expect(within(canvas.getByTestId('desk.spaces.northbank')).getByText(/Reader/)).toBeTruthy(),
      TIMEOUT,
    );
  },
};

/** The Desk mailbox. Each email shows the client the rule sent it to, and how far that client's agent has come. */
export const InboxAndRouter: Story = {
  args: { block: InboxOnly },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('desk.send', {}, TIMEOUT));
    await waitFor(() => expect(canvas.getByTestId('inbox.message.status').textContent).toBe('Reply drafted'), TIMEOUT);
  },
};

/** The facts one agent recorded from its client's emails, each with the email it came from. */
export const Facts: Story = { args: { block: NorthbankFacts, initial: 8 } };

/** The general facts in Knowledge, which every agent reads and none may write. */
export const Knowledge: Story = { args: { block: KnowledgeFacts } };

/** An agent of no client: Tallypay's agent asks it about the rules, and it answers from a Rulebook only it can read. */
export const Delegation: Story = {
  args: { block: Analyst, initial: 5 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(
      () => expect(canvas.getByText('Tallypay agent · Found: Branch Guidance: section 1.')).toBeTruthy(),
      TIMEOUT,
    );
  },
};

/** One agent's plan: a task for each request, with its steps. */
export const Plan: Story = { args: { block: NorthbankTasks, initial: 8 } };

/**
 * The inbox, then the tasks that came of it. Select a message for its tasks alone, or a task for its email, its draft and
 * the sources of the draft.
 */
export const MasterTaskList: Story = {
  args: { block: InboxAndTasks, initial: 12 },
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByTestId('desk.master', {}, TIMEOUT));
    const tree = await list.findByRole('tree', {}, TIMEOUT);
    // More tasks than fit must scroll inside the panel, not run past its foot.
    await waitFor(() => expect(tree.scrollHeight).toBeGreaterThan(tree.clientHeight), TIMEOUT);
    tree.scrollTo({ top: tree.scrollHeight });
    await waitFor(() => expect(tree.scrollTop).toBeGreaterThan(0), TIMEOUT);

    // A message shows its own tasks and no others, until the filter is cleared.
    const canvas = within(canvasElement);
    // The only email with this subject: two clients ask about a licence renewal.
    await userEvent.click(await canvas.findByText('Card data', {}, TIMEOUT));
    await waitFor(() => expect(list.getByText(/^Tasks from this message: \d open of 1$/)).toBeTruthy(), TIMEOUT);
    // The detail shows the email and the reply, then what the reply rests on.
    await waitFor(() => expect(canvas.getAllByTestId('message-header').length).toBeGreaterThan(0), TIMEOUT);
    await waitFor(() => expect(canvas.getAllByTestId('desk.citation.client')).toHaveLength(1), TIMEOUT);
    await userEvent.click(list.getByTestId('desk.clear'));
    await waitFor(() => expect(list.queryByText(/from this message/)).toBeNull(), TIMEOUT);

    // The timeline's names are a tree too: the arrows move between them, and Enter opens the task.
    await userEvent.click(list.getByTestId('desk.view'));
    const [, , clicked] = await list.findAllByTestId('gantt.legend.row', {}, TIMEOUT);
    await userEvent.click(clicked);
    await waitFor(() => expect(clicked).toHaveFocus(), TIMEOUT);
    await userEvent.keyboard('{ArrowUp}');
    // By focus and not by position: tasks still arrive while this runs.
    const focused = await waitFor(() => {
      const row = list.getAllByTestId('gantt.legend.row').find((row) => row === document.activeElement);
      if (!row || row === clicked) {
        throw new Error('The focus did not move to another row.');
      }
      return row;
    }, TIMEOUT);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(focused.closest('[aria-selected="true"]')).not.toBeNull(), TIMEOUT);
  },
};

/** The operator's queue. Answering an exception takes it off the list, and its agent finishes the task. */
export const ExceptionsInbox: Story = {
  args: { block: Exceptions, initial: 8 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByTestId('desk.exceptions.item', {}, TIMEOUT);
    // The question follows the conversation in the same column, so the operator reads down to it.
    const question = await canvas.findByTestId('desk.task.question', {}, TIMEOUT);
    await expect(canvas.getByTestId('desk.task.conversation')).toContainElement(question);
  },
};
