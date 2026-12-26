//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Agent from '@dxos/compute/Agent';
import * as Project from '@dxos/compute/Project';
import * as ComputeWorkspace from '@dxos/compute/Workspace';
import { Feed, Obj, Ref } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import { Task } from '@dxos/types';

import * as Workspace from './Workspace.ts';

describe('Workspace', () => {
  test('a worktree key names the chat it belongs to', ({ expect }) => {
    const spaceId = SpaceId.random();
    const chatId = Obj.ID.random();
    expect(Workspace.parseWorktreeKey(`${spaceId}_${chatId}`)).toEqual({ spaceId, chatId });
    expect(Workspace.parseWorktreeKey('not-a-key')).toBeUndefined();
    expect(Workspace.parseWorktreeKey(`${spaceId}_${chatId}_extra`)).toBeUndefined();
  });

  test('a branch reads like the chat and stays unique to it', ({ expect }) => {
    const chat = Agent.makeSession({ name: 'Fix the flaky test (again!)', feed: Ref.make(Feed.make()) });
    const branch = Workspace.branchName(chat);
    expect(branch).toBe(`composer/fix-the-flaky-test-again-${chat.id.slice(-8).toLowerCase()}`);

    const unnamed = Agent.makeSession({ feed: Ref.make(Feed.make()) });
    expect(Workspace.branchName(unnamed)).toBe(`composer/${unnamed.id.slice(-8).toLowerCase()}`);
  });

  test('a recorded branch outlives a rename', ({ expect }) => {
    const chat = Agent.makeSession({ feed: Ref.make(Feed.make()) });
    const first = Workspace.branchName(chat);
    Workspace.recordBranch(chat, first);
    Obj.update(chat, (chat) => {
      chat.name = 'Titled later';
    });
    expect(Workspace.branchName(chat)).toBe(first);
  });

  test("a chat works in its own folder, else its project's, and in neither when they are on other devices", ({
    expect,
  }) => {
    const project = Project.make({ name: 'Code' });
    const chat = Agent.makeSession({ feed: Ref.make(Feed.make()) });
    Obj.setParent(chat, project);
    const folderOn = (device: string, state?: { repositories: Record<string, string> }) =>
      Workspace.sessionFolder(chat, { device, state });
    expect(folderOn('laptop')).toEqual({});
    expect(folderOn('laptop', { repositories: { [project.id]: '/before' } })).toEqual({ folder: '/before' });

    ComputeWorkspace.setHostPath(project, 'laptop', '/project');
    expect(folderOn('laptop')).toEqual({ folder: '/project' });
    expect(folderOn('desktop')).toEqual({ elsewhere: 'project' });
    expect(folderOn('desktop', { repositories: { [project.id]: '/before' } })).toEqual({ folder: '/before' });

    ComputeWorkspace.setHostPath(chat, 'desktop', '/own');
    expect(folderOn('desktop')).toEqual({ folder: '/own' });
    expect(folderOn('laptop')).toEqual({ elsewhere: 'chat' });
  });

  test('a delegated chat has a worktree whichever folder it has, settled by its first turn', ({ expect }) => {
    const task = Ref.make(Task.make({ title: 'Fix it' }));
    const chat = Agent.makeSession({ feed: Ref.make(Feed.make()) });
    ComputeWorkspace.setHostPath(chat, 'laptop', '/own');
    expect(Workspace.isIsolated(chat, { started: false })).toBe(false);

    Obj.update(chat, (chat) => {
      chat.tasks = [task];
    });
    expect(Workspace.isIsolated(chat, { started: false })).toBe(true);
    // Given a task after it began in the folder itself.
    expect(Workspace.isIsolated(chat, { started: true })).toBe(false);
    Workspace.recordBranch(chat, 'composer/fix');
    expect(Workspace.isIsolated(chat, { started: true })).toBe(true);
    Obj.update(chat, (chat) => {
      chat.tasks = [];
    });
    expect(Workspace.isIsolated(chat, { started: true })).toBe(true);
  });

  test("moves a project's old folder onto the project without overwriting one already set", ({ expect }) => {
    const moved = Project.make({ name: 'Moved' });
    const kept = Project.make({ name: 'Kept' });
    const blank = Project.make({ name: 'Blank' });
    ComputeWorkspace.setHostPath(kept, 'laptop', '/current');
    ComputeWorkspace.setHostPath(moved, 'desktop', '/desktop');

    let state = Workspace.moveProjectFolder(moved, {
      device: 'laptop',
      state: {
        repositories: {
          [moved.id]: '  /Users/ada/code  ',
          [kept.id]: '/old',
          [blank.id]: '   ',
          unknown: '/elsewhere',
        },
      },
    });
    expect(ComputeWorkspace.hostPath(ComputeWorkspace.get(moved), 'laptop')).toBe('/Users/ada/code');
    expect(ComputeWorkspace.hostPath(ComputeWorkspace.get(moved), 'desktop')).toBe('/desktop');

    state = Workspace.moveProjectFolder(kept, { device: 'laptop', state });
    expect(ComputeWorkspace.hostPath(ComputeWorkspace.get(kept), 'laptop')).toBe('/current');

    state = Workspace.moveProjectFolder(blank, { device: 'laptop', state });
    expect(ComputeWorkspace.get(blank)).toEqual([]);
    expect(state).toEqual({ repositories: { unknown: '/elsewhere' } });
  });
});
