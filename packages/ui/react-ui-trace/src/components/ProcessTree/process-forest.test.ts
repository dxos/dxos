//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Process from '@dxos/compute/Process';

import { makeProcess } from '../../testing/index.ts';
import { type ProcessDescription, buildProcessForest } from './ProcessTree.tsx';

const processOf = (pid: string, state: Process.State, startedAt: number, parentPid?: string) =>
  makeProcess({
    pid: Process.ID.make(pid),
    parentPid: parentPid === undefined ? null : Process.ID.make(parentPid),
    state,
    name: pid,
    startedAt,
  });

const mailbox = { id: 'mailbox', label: 'Personal' };
const routine = { id: 'routine', label: 'Draft replies' };
const other = { id: 'other', label: 'Sender counts' };

const descriptions: Record<string, ProcessDescription> = {
  a: { groups: [mailbox, routine] },
  b: { groups: [mailbox, other] },
  child: { groups: [mailbox, routine] },
};
const describeProcess = (process: Process.Process) => descriptions[process.pid];

describe('buildProcessForest', () => {
  test('files root processes under shared groups and leaves the rest at the top', ({ expect }) => {
    const root = buildProcessForest(
      [
        processOf('a', Process.State.RUNNING, 1),
        processOf('b', Process.State.SUCCEEDED, 2),
        processOf('loose', Process.State.RUNNING, 3),
        processOf('child', Process.State.RUNNING, 4, 'a'),
      ],
      3,
      new Map(),
      describeProcess,
    );
    const group = root.children.find((node) => node.group?.id === 'mailbox');
    expect(root.children).toHaveLength(2);
    expect(root.children.some((node) => node.process?.pid === 'loose')).toBe(true);
    expect(group?.group?.pids.toSorted()).toEqual(['a', 'b']);
    expect(group?.group?.active).toBe(true);
    expect(group?.children.map((node) => [node.group?.id, node.group?.active])).toEqual(
      expect.arrayContaining([
        ['routine', true],
        ['other', false],
      ]),
    );
    const [process] = group?.children.find((node) => node.group?.id === 'routine')?.children ?? [];
    expect(process.children.map((node) => node.process?.pid)).toEqual(['child']);
  });

  test('keeps groups apart when an id holds a slash', ({ expect }) => {
    const groupsOf: Record<string, string[]> = { a: ['x/y'], b: ['x', 'y'] };
    const root = buildProcessForest(
      [processOf('a', Process.State.RUNNING, 1), processOf('b', Process.State.RUNNING, 2)],
      3,
      new Map(),
      ({ pid }) => ({ groups: groupsOf[pid].map((id) => ({ id, label: id })) }),
    );
    const slashed = root.children.find((node) => node.group?.id === 'x/y');
    const nested = root.children.find((node) => node.group?.id === 'x')?.children[0];
    expect(nested?.group?.id).toBe('y');
    expect(slashed?.id).not.toBe(nested?.id);
  });
});
