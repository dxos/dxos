//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Project from '@dxos/compute/Project';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Feed, Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { Connection, Cursor } from '@dxos/link';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as TracePanel from '@dxos/plugin-assistant/TracePanel';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { DocumentPlugin } from '@dxos/plugin-document/testing';
import * as GooglePlugin from '@dxos/plugin-google/GooglePlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { InboxPlugin } from '@dxos/plugin-inbox/testing';
import { RoutinePlugin } from '@dxos/plugin-routine/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { useSpaces } from '@dxos/react-client/echo';
import { ViewStateProvider } from '@dxos/react-ui-attention';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { TagIndex, Text } from '@dxos/schema';
import { Outline, Task, TaskSet } from '@dxos/types';

import { storyParameters } from '../../testing/index.ts';
import {
  type TraceScenario,
  agentSessions,
  busyWorkspace,
  finishedAndRemote,
  mailboxRoutines,
  makeStaticProcessManager,
  nothingRunning,
  seedTraceScenario,
  sessionObjects,
  ungrouped,
} from '../../testing/trace-space.ts';

const TYPES = [
  Agent.Agent,
  Agent.Session,
  Connection.Connection,
  Cursor.Cursor,
  Feed.Feed,
  Instructions.Instructions,
  Mailbox.Mailbox,
  Operation.PersistentOperation,
  Outline.Outline,
  Project.Project,
  Routine.Routine,
  Script.Script,
  TagIndex.TagIndex,
  Task.Task,
  TaskSet.TaskSet,
  Text.Text,
  Trace.Message,
  Trigger.Trigger,
];

type StoryArgs = { scenario: TraceScenario };

const DefaultStory = (_: StoryArgs) => {
  const [space] = useSpaces();
  if (!space) {
    return <></>;
  }

  return (
    <ViewStateProvider>
      <TracePanel.TracePanel space={space} attendableId={space.id} onProcessTerminate={() => {}} />
    </ViewStateProvider>
  );
};

/**
 * The trace panel over a process manager that reports a fixed set of processes, in a space holding the objects they
 * work for: each process is filed under its agent and session, or under the object and routine it runs for.
 */
const meta = {
  title: 'stories/stories-assistant/trace/TracePanel',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'column', classNames: 'w-(--dx-complementary-sidebar-size) overflow-hidden' }),
    withPluginManager<StoryArgs>(({ args: { scenario } }) => {
      const { manager, setProcesses } = makeStaticProcessManager();
      return {
        // Contributed before the plugins start, so it comes ahead of the runtime's own manager.
        capabilities: [Capability.contribute(Capabilities.ProcessManager, manager)],
        plugins: [
          ...CorePlugins.make(),
          ClientPlugin.make({
            types: TYPES,
            onClientInitialized: ({ client }) =>
              Effect.gen(function* () {
                const { defaultSpace } = yield* initializeIdentity(client);
                yield* Effect.promise(() => defaultSpace.waitUntilReady());
                setProcesses(yield* seedTraceScenario(defaultSpace, scenario));
              }),
          }),
          AssistantPlugin.make(),
          RoutinePlugin.make(),
          DocumentPlugin.make(),
          InboxPlugin.make(),
          GooglePlugin.make(),
        ],
      };
    }),
  ],
  parameters: storyParameters,
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

const TIMEOUT = 30_000;

/** Whether some row named by the path's last label has the labels before it as its ancestors, outermost first. */
const hasPath = (tree: HTMLElement, path: string[]): boolean => {
  // The rows are flat and in order, so a row's ancestors are the last rows seen at each lower level.
  let matched = 0;
  for (const row of tree.querySelectorAll<HTMLElement>('[aria-level]')) {
    const depth = Number(row.getAttribute('aria-level')) - 1;
    matched = Math.min(matched, depth);
    if (matched === depth && within(row).queryAllByText(path[depth], { exact: true }).length > 0) {
      matched = depth + 1;
      if (matched === path.length) {
        return true;
      }
    }
  }
  return false;
};

/** Waits until the tree shows each path of labels, outermost first, each under the one before it. */
const expectPaths =
  (...paths: string[][]): NonNullable<Story['play']> =>
  async ({ canvasElement }) => {
    const tree = await within(canvasElement).findByRole('tree', {}, { timeout: TIMEOUT });
    for (const path of paths) {
      await waitFor(() => expect(hasPath(tree, path), path.join(' > ')).toBe(true), { timeout: TIMEOUT });
    }
  };

/** Agent, then session, then the session's process with its tool calls; a chat of no agent is at the top. */
export const AgentSessions: Story = {
  args: { scenario: agentSessions },
  play: expectPaths(
    ['Chief of Staff', 'Plan the Lisbon offsite', 'Agent', 'Read email'],
    ['Researcher', 'Local-first database landscape', 'Agent', 'Compare sync protocols', 'Update'],
    ['Reply to the landlord', 'Agent', 'Draft email'],
  ),
};

/** Mailbox, then routine, then the script or operation it runs. */
export const MailboxRoutines: Story = {
  args: { scenario: mailboxRoutines },
  play: expectPaths(
    ['Work', 'Draft replies — Work', 'Draft replies — Work'],
    ['Work', 'Analyze — Work', 'Analyze Mailbox', 'Classify Mailbox'],
    ['Personal', 'Summarize every message — Personal', 'Summarize every message — Personal'],
  ),
};

/** Agents, routines, a connector's sync, a project's routine and an operation run on an object, side by side. */
export const BusyWorkspace: Story = {
  args: { scenario: busyWorkspace },
  play: expectPaths(
    ['Chief of Staff', 'Plan the Lisbon offsite', 'Agent', 'Read email'],
    ['Work', 'Extract Mailbox'],
    ['Gmail · ada@acme.example', 'Sync — Gmail · ada@acme.example', 'Sync Google Mail'],
    ['Sender Ledger', 'Weekly digest', 'Run Instructions'],
  ),
};

/** A failure, a run of three invocations, and work EDGE did, one of which never reported its end. */
export const FinishedAndRemote: Story = {
  args: { scenario: finishedAndRemote },
  play: expectPaths(
    ['Researcher', 'Local-first database landscape', 'Agent'],
    ['Work', 'Analyze — Work', 'Analyze Mailbox'],
  ),
};

/** A process whose routine is gone keeps its own name at the top level. */
export const Ungrouped: Story = {
  args: { scenario: ungrouped },
  play: expectPaths(['Analyze Mailbox'], ['Work', 'Draft replies — Work']),
};

/** The sessions section lists every session, running or not, with the objects it is associated with and how. */
export const SessionObjects: Story = {
  args: { scenario: sessionObjects },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Sessions' }, { timeout: TIMEOUT }));
    const row = await canvas.findByText('Reply to the landlord', {}, { timeout: TIMEOUT });
    const tree = row.closest<HTMLElement>('[role=tree]');
    if (!tree) {
      throw new Error('The session is not in a tree.');
    }
    for (const [session, object, relation] of [
      ['Plan the Lisbon offsite', 'Lisbon offsite', 'Companion'],
      ['Plan the Lisbon offsite', 'Book the venue', 'Task'],
      ['Budget review', 'Lisbon offsite', 'Context'],
      ['Budget review', 'Receipts', 'Context'],
    ]) {
      await waitFor(() => expect(hasPath(tree, [session, object]), `${session} > ${object}`).toBe(true), {
        timeout: TIMEOUT,
      });
      await expect(within(tree).getAllByText(relation).length).toBeGreaterThan(0);
    }
  },
};

const RetargetStory = (args: StoryArgs) => {
  const [space] = useSpaces();
  const triggers = useQuery(space?.db, Filter.type(Trigger.Trigger));
  const mailboxes = useQuery(space?.db, Filter.type(Mailbox.Mailbox));
  const handleRetarget = () => {
    const personal = mailboxes.find((mailbox) => mailbox.name === 'Personal');
    for (const trigger of triggers) {
      Obj.update(trigger, (trigger) => {
        if (personal && trigger.spec?.kind === 'feed') {
          trigger.spec.feed = personal.feed;
        }
      });
    }
  };

  return (
    <>
      <Button.Root label='Move to Personal' onClick={handleRetarget} />
      <DefaultStory {...args} />
    </>
  );
};

/** A routine pointed at another mailbox moves there at once, since the panel follows the trigger as it is now. */
export const Retargeted: Story = {
  args: { scenario: mailboxRoutines },
  render: RetargetStory,
  play: async (context) => {
    await expectPaths(['Work', 'Draft replies — Work'])(context);
    await userEvent.click(within(context.canvasElement).getByRole('button', { name: 'Move to Personal' }));
    await expectPaths(['Personal', 'Draft replies — Work'])(context);
  },
};

export const Empty: Story = {
  args: { scenario: nothingRunning },
};
