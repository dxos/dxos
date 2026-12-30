//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { describe, test } from 'vitest';

import * as Agent from '@dxos/compute/Agent';
import * as Project from '@dxos/compute/Project';
import { Feed, Obj, Ref } from '@dxos/echo';

import * as Workspace from './Workspace.ts';

const LAPTOP = 'laptop';
const DESKTOP = 'desktop';

const makeSession = (parent?: Obj.Unknown) =>
  Agent.makeSession({ feed: Ref.make(Feed.make()), ...(parent ? { [Obj.Parent]: parent } : {}) });

const resolve = (session: Agent.Session, device: string | undefined) =>
  Effect.runSyncExit(Workspace.resolveHostPath(session, device));

describe('Workspace', () => {
  test('each device keeps its own folder, and clearing one leaves the other', ({ expect }) => {
    const session = makeSession();
    Workspace.setHostPath(session, LAPTOP, '/laptop/code');
    Workspace.setHostPath(session, DESKTOP, '/desktop/code');
    Workspace.setHostPath(session, LAPTOP, '/laptop/other');
    expect(Workspace.hostPath(Workspace.get(session), LAPTOP)).toBe('/laptop/other');
    expect(Workspace.hostPath(Workspace.get(session), DESKTOP)).toBe('/desktop/code');

    Workspace.setHostPath(session, LAPTOP, undefined);
    expect(Workspace.hostPath(Workspace.get(session), LAPTOP)).toBeUndefined();
    expect(Workspace.hostPath(Workspace.get(session), DESKTOP)).toBe('/desktop/code');
  });

  test("a session works in its own folder, else its project's, else none", ({ expect }) => {
    const project = Project.make({ name: 'Project' });
    const session = makeSession(project);
    expect(resolve(session, LAPTOP)).toEqual(Exit.succeed(undefined));

    Workspace.setHostPath(project, LAPTOP, '/project');
    expect(resolve(session, LAPTOP)).toEqual(Exit.succeed('/project'));

    Workspace.setHostPath(session, LAPTOP, '/worktree');
    expect(resolve(session, LAPTOP)).toEqual(Exit.succeed('/worktree'));

    Workspace.setHostPath(session, LAPTOP, undefined);
    expect(resolve(session, LAPTOP)).toEqual(Exit.succeed('/project'));
  });

  test('a folder on another device is an error, never a different folder here', ({ expect }) => {
    const project = Project.make({ name: 'Project' });
    Workspace.setHostPath(project, LAPTOP, '/project');
    const session = makeSession(project);
    Workspace.setHostPath(session, DESKTOP, '/worktree');
    expect(Exit.isFailure(resolve(session, LAPTOP))).toBe(true);
    expect(Exit.isFailure(resolve(session, undefined))).toBe(true);
  });

  test('a folder that is not a full path is an error, as it would name a machine', ({ expect }) => {
    const session = makeSession();
    Workspace.setHostPath(session, LAPTOP, 'host');
    expect(Exit.isFailure(resolve(session, LAPTOP))).toBe(true);
    Workspace.setHostPath(session, LAPTOP, 'C:\\code');
    expect(resolve(session, LAPTOP)).toEqual(Exit.succeed('C:\\code'));
  });

  test('a session started where another works does not follow it afterwards', ({ expect }) => {
    const caller = makeSession();
    Workspace.setHostPath(caller, LAPTOP, '/worktree');
    const session = makeSession();
    Workspace.set(session, Workspace.get(caller));
    Workspace.setHostPath(caller, LAPTOP, '/moved');
    expect(resolve(session, LAPTOP)).toEqual(Exit.succeed('/worktree'));
  });

  test('a session made from another works in the same folder, whether or not it is in the project', ({ expect }) => {
    const project = Project.make({ name: 'Project' });
    Workspace.setHostPath(project, LAPTOP, '/project');
    const source = makeSession(project);

    const outside = makeSession();
    Agent.inheritAnnotations(outside, source);
    expect(resolve(outside, LAPTOP)).toEqual(Exit.succeed('/project'));

    // One in the project reads the folder there, so it follows the project when that moves.
    const inside = makeSession(project);
    Agent.inheritAnnotations(inside, source);
    expect(Workspace.get(inside)).toEqual([]);
    Workspace.setHostPath(project, LAPTOP, '/moved');
    expect(resolve(inside, LAPTOP)).toEqual(Exit.succeed('/moved'));

    Workspace.setHostPath(source, LAPTOP, '/worktree');
    Agent.inheritAnnotations(inside, source);
    expect(resolve(inside, LAPTOP)).toEqual(Exit.succeed('/worktree'));

    // A folder that was cleared is none, so the project's counts again.
    Workspace.setHostPath(source, LAPTOP, undefined);
    const cleared = makeSession();
    Agent.inheritAnnotations(cleared, source);
    expect(resolve(cleared, LAPTOP)).toEqual(Exit.succeed('/moved'));
  });
});
