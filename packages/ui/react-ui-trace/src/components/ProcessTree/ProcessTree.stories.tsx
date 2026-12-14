//
// Copyright 2025 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Option from 'effect/Option';
import React, { useState } from 'react';

import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Annotation } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { makeOperationMessage, makeProcess } from '../../testing/index.ts';
import { translations } from '../../translations.ts';
import { ProcessTree, type ProcessTreeProps } from './ProcessTree.tsx';
import { mergeTracedProcesses, processesFromTrace, runsFromTrace } from './traced-processes.ts';

const processes: Process.Process[] = [
  makeProcess({
    pid: Process.ID.make('97793611-815e-4a67-bc04-60fa67b2c987'),
    name: 'Trigger watcher',
    state: Process.State.RUNNING,
    metrics: { wallTime: 4200, inputCount: 12, outputCount: 3 },
  }),
  makeProcess({
    pid: Process.ID.make('531e9b15-57f5-472c-8cad-f81eb2a5b564'),
    parentPid: Process.ID.make('97793611-815e-4a67-bc04-60fa67b2c987'),
    name: 'Summarize document',
    state: Process.State.SUCCEEDED,
    completedAt: Option.some(Date.now() - 2_000),
    metrics: { wallTime: 1500, inputCount: 1, outputCount: 1 },
  }),
  makeProcess({
    pid: Process.ID.make('98c8d4b6-7b20-4267-a6df-4ca227bcb86d'),
    parentPid: Process.ID.make('97793611-815e-4a67-bc04-60fa67b2c987'),
    name: 'Translate content',
    state: Process.State.HYBERNATING,
    metrics: { wallTime: 800, inputCount: 1, outputCount: 0 },
  }),
  makeProcess({
    pid: Process.ID.make('4d72c688-750b-47f2-87da-8a464e141b74'),
    name: 'Data pipeline',
    state: Process.State.FAILED,
    error: { name: 'Error', message: 'Connection timeout' },
    metrics: { wallTime: 3100, inputCount: 5, outputCount: 2 },
  }),
  makeProcess({
    pid: Process.ID.make('030098d2-4e77-4569-ae77-1c6c34bf0136'),
    name: 'Idle listener',
    state: Process.State.IDLE,
  }),
  makeProcess({
    pid: Process.ID.make('0c4dca89-0e13-4ad7-aa7a-d10deb8333ed'),
    name: 'Shutting down',
    state: Process.State.TERMINATING,
  }),
  makeProcess({
    pid: Process.ID.make('1620e57f-c9bf-4b76-b3b3-10f96c36a8b3'),
    name: 'Completed cleanup',
    state: Process.State.TERMINATED,
    completedAt: Option.some(Date.now() - 5_000),
  }),
];

/** The story holds the selection, as the trace panel does, so a click can be seen to take. */
const DefaultStory = (props: ProcessTreeProps) => {
  const [selected, setSelected] = useState<readonly string[]>([]);
  return <ProcessTree {...props} selected={selected} onSelectedChange={setSelected} />;
};

const meta: Meta<typeof ProcessTree> = {
  title: 'ui/react-ui-trace/ProcessTree',
  component: ProcessTree,
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column', classNames: 'w-(--dx-complementary-sidebar-size)' })],
  parameters: { translations },
} satisfies Meta<typeof ProcessTree>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    processes: processes,
    onProcessTerminate: (process) => {
      log.info('terminate', process);
    },
  },
};

export const WithNestedChildren: Story = {
  args: {
    ...Default.args,
    depth: 2,
  },
};

const edge = { runtimeName: Trace.CommonRuntimeName.edgeWorkerLoader };

/** Invocations a remote trigger ran on EDGE, as the space's trace feed reports them. */
const edgeTrace = (now: number): Trace.Message[] => [
  makeOperationMessage({ meta: { pid: 'edge-running', processName: 'Sync Inbox', ...edge }, timestamp: now - 42_000 }),
  makeOperationMessage({ meta: { pid: 'edge-done', processName: 'Triage Mail', ...edge }, timestamp: now - 120_000 }),
  makeOperationMessage({
    meta: { pid: 'edge-done', processName: 'Triage Mail', ...edge },
    timestamp: now - 113_500,
    end: { outcome: 'success' },
  }),
  makeOperationMessage({
    meta: { pid: 'edge-lost', processName: 'Summarize Notes', ...edge },
    timestamp: now - 3 * 60 * 60_000,
  }),
];

/** A process EDGE hosts that the client's EDGE process manager lists, so it is live here. */
const listedFromEdge = makeProcess({
  pid: Process.ID.make('6b1f3f0e-2d1c-4b8e-9a51-0f3c2a7d9e14'),
  name: 'Meeting participant',
  state: Process.State.RUNNING,
  params: {
    name: 'Meeting participant',
    annotations: Annotation.buildDictionary((dictionary) =>
      Annotation.setDictionary(dictionary, Process.LocationAnnotation, { kind: 'edge', space: SpaceId.random() }),
    ),
  },
});

/**
 * The live tree joined with what ran on EDGE: a cloud marks the remote rows, traced or listed live by the EDGE
 * manager; only the live ones offer terminate.
 */
export const WithRemoteProcesses: Story = {
  args: {
    ...Default.args,
    processes: mergeTracedProcesses([...processes, listedFromEdge], processesFromTrace(edgeTrace(Date.now()))),
  },
};

/** A feed catch-up of five batches, the last still running: the trace names the first batch as each one's run. */
const catchUpTrace = (now: number): Trace.Message[] =>
  [0, 1, 2, 3, 4].flatMap((index) => {
    const meta = {
      pid: `batch-${index}`,
      processName: 'Annotate nouns',
      ...(index > 0 ? { runId: 'batch-0' } : {}),
      ...(index < 4 ? { continues: true } : {}),
    };
    const startedAt = now - 5_000 + index * 1_000;
    return [
      makeOperationMessage({ meta, timestamp: startedAt }),
      ...(index < 4 ? [makeOperationMessage({ meta, timestamp: startedAt + 600, end: { outcome: 'success' } })] : []),
    ];
  });

/** A run of several invocations is one folded row; expanding it lists them. */
export const WithRun: Story = {
  args: {
    ...Default.args,
    processes: [...processes, ...processesFromTrace(catchUpTrace(Date.now()))],
    runs: runsFromTrace(catchUpTrace(Date.now())),
  },
};
