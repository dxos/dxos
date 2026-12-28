//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as Agent from '@dxos/compute/Agent';
import * as Project from '@dxos/compute/Project';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { getObjectCore } from '@dxos/echo-client';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { SpaceId } from '@dxos/keys';
import * as CodingWorkspace from '@dxos/plugin-coding/Workspace';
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
    const chat = Agent.makeSession({ feed: Ref.make(Feed.make()), [Obj.Parent]: project });
    const folderOn = (device: string, state?: { repositories: Record<string, string> }) =>
      Effect.runSync(Workspace.sessionFolder(chat, { device, state }));
    expect(folderOn('laptop')).toEqual({});
    expect(folderOn('laptop', { repositories: { [project.id]: '/before' } })).toEqual({ folder: '/before' });

    CodingWorkspace.setHostPath(project, 'laptop', '/project');
    expect(folderOn('laptop')).toEqual({ folder: '/project' });
    expect(folderOn('desktop')).toEqual({ elsewhere: 'project' });
    expect(folderOn('desktop', { repositories: { [project.id]: '/before' } })).toEqual({ folder: '/before' });

    CodingWorkspace.setHostPath(chat, 'desktop', '/own');
    expect(folderOn('desktop')).toEqual({ folder: '/own' });
    expect(folderOn('laptop')).toEqual({ elsewhere: 'chat' });
  });

  test("a chat's folder is an error while what the chat belongs to is not available", async ({ expect }) => {
    await Effect.gen(function* () {
      const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(Feed.make()) }));
      expect(yield* Workspace.sessionFolder(chat, { device: 'laptop' })).toEqual({});

      getObjectCore(chat).setParent({ '/': Obj.getURI(Project.make({ name: 'Gone' })) });
      const error = yield* Effect.flip(Workspace.sessionFolder(chat, { device: 'laptop' }));
      expect(error).toBeInstanceOf(Agent.SessionUnavailableError);

      CodingWorkspace.setHostPath(chat, 'laptop', '/own');
      expect(yield* Workspace.sessionFolder(chat, { device: 'laptop' })).toEqual({ folder: '/own' });
    }).pipe(
      Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Agent.Session, Project.Project] })),
      EffectEx.runPromise,
    );
  });

  test('a delegated chat has a worktree whichever folder it has, settled by its first turn', ({ expect }) => {
    const task = Ref.make(Task.make({ title: 'Fix it' }));
    const chat = Agent.makeSession({ feed: Ref.make(Feed.make()) });
    CodingWorkspace.setHostPath(chat, 'laptop', '/own');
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
});
