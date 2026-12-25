//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, within } from 'storybook/test';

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
import { Feed } from '@dxos/echo';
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

/** Waits until the tree shows each path of labels, outermost first, at one level deeper each. */
const expectPaths =
  (...paths: string[][]): NonNullable<Story['play']> =>
  async ({ canvasElement }) => {
    const tree = await within(canvasElement).findByRole('tree', {}, { timeout: TIMEOUT });
    for (const path of paths) {
      for (const [level, name] of path.entries()) {
        const rows = await within(tree).findAllByText(name, { exact: true }, { timeout: TIMEOUT });
        const levels = rows.map((row) => row.closest('[aria-level]')?.getAttribute('aria-level'));
        await expect(levels, name).toContain(String(level + 1));
      }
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

export const Empty: Story = {
  args: { scenario: nothingRunning },
};
