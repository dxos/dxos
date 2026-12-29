//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import { layerCurrentProcess } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Project from '@dxos/compute/Project';
import * as Skill from '@dxos/compute/Skill';
import { Annotation, Database, Feed, Obj, Ref } from '@dxos/echo';
import { getObjectCore } from '@dxos/echo-client';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Identity } from '@dxos/halo';
import * as Workspace from '@dxos/plugin-coding/Workspace';

import { DevShellOperationHandlerSet } from '#operations';
import { DevServerMachine } from '#shell';
import { DevShellSkill } from '#skills';
import { DevShellOperation } from '#types';

import { type Host, startHost } from '../vite-plugin/testing.ts';
import { machineFor } from './workspace-machine.ts';

/**
 * Covers the wiring the app depends on: the skill's tool ids resolving to these definitions, the
 * lazy handler modules loading, and each handler returning something its own output schema accepts.
 * The harness itself is tested in `vite-plugin/*.test.ts`.
 */
describe('dev shell operations', () => {
  let root: string;
  let host: Host;
  let realFetch: typeof globalThis.fetch;

  beforeAll(async () => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-shell-ops-')));
    host = await startHost({ root });

    // The client posts to a same-origin path, which is what the browser gives it and node does not;
    // this supplies the origin the page would have.
    realFetch = globalThis.fetch;
    const patched: typeof globalThis.fetch = (input, init) =>
      realFetch(typeof input === 'string' && input.startsWith('/') ? new URL(input, host.path) : input, init);
    globalThis.fetch = patched;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await host.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('the skill exposes exactly the harness tools', ({ expect }) => {
    expect([...DevShellSkill.make().tools]).to.deep.eq([
      Skill.toolName(DevShellOperation.Bash),
      Skill.toolName(DevShellOperation.Edits),
    ]);
  });

  test('bash returns a successful run', async ({ expect }) => {
    const result = await invoke(DevShellOperation.Bash, { script: 'echo hi' });
    expect(result.success).to.be.true;
    expect(result.exitCode).to.eq(0);
    expect(result.stdout).to.eq('hi\n');
    expect(result.cwd).to.eq(root);
  });

  test('bash reports a killed script as exit code -1', async ({ expect }) => {
    const result = await invoke(DevShellOperation.Bash, { script: 'sleep 30', timeout: 250 });
    expect(result.success).to.be.false;
    expect(result.exitCode).to.eq(-1);
    expect(result.timedOut).to.be.true;
  });

  test('edits applies a batch', async ({ expect }) => {
    fs.writeFileSync(path.join(root, 'a.ts'), 'const value = 1;\n');

    const result = await invoke(DevShellOperation.Edits, {
      edits: [{ path: 'a.ts', oldString: 'value = 1', newString: 'value = 2' }],
    });
    expect(result.applied).to.be.true;
    expect(result.files).to.deep.eq([{ path: 'a.ts', replacements: 1 }]);
    expect(fs.readFileSync(path.join(root, 'a.ts'), 'utf8')).to.eq('const value = 2;\n');
  });

  test('edits reports a failed match as a result the model can act on', async ({ expect }) => {
    const result = await invoke(DevShellOperation.Edits, {
      edits: [{ path: 'ghost.ts', oldString: 'a', newString: 'b' }],
    });
    expect(result.applied).to.be.false;
    expect(result.error).to.be.a('string');
  });

  const DEVICE = 'this-device';

  describe('in a session', () => {
    let folder: string;

    beforeAll(() => {
      folder = path.join(root, 'workspace');
      fs.mkdirSync(path.join(folder, 'nested'), { recursive: true });
    });

    const makeSession = () => Agent.makeSession({ feed: Ref.make(Feed.make()) });

    /** Points `object` at a parent the database does not have, as on a device it has not reached yet. */
    const loseParent = (object: Obj.Unknown, parent: Obj.Unknown) =>
      getObjectCore(object).setParent({ '/': Obj.getURI(parent) });

    const run = <A, E>(effect: Effect.Effect<A, E, MachineService.MachineService>) =>
      EffectEx.runPromise(effect.pipe(Effect.provide(machines)));

    test('commands and files are held to its folder', async ({ expect }) => {
      const session = makeSession();
      Workspace.setHostPath(session, DEVICE, folder);
      const machine = await run(machineFor(session, DEVICE));

      const result = await run(machine.exec({ command: 'pwd; echo "$DX_DEV_SHELL_ROOT"', cwd: 'nested' }));
      expect(result.stdout).to.eq(`${path.join(folder, 'nested')}\n${folder}\n`);

      await run(machine.writeFile('written.txt', new TextEncoder().encode('here')));
      expect(fs.readFileSync(path.join(folder, 'written.txt'), 'utf8')).to.eq('here');
      expect(fs.existsSync(path.join(root, 'written.txt'))).to.be.false;

      // The dev server's own root is outside the session's folder like any other directory.
      await expect(run(machine.exec({ command: 'pwd', cwd: root }))).rejects.toThrow(/outside/);
      await expect(run(machine.listFiles(root))).rejects.toThrow(/outside/);
    });

    test("a session with no folder uses the dev server's root", async ({ expect }) => {
      const machine = await run(machineFor(makeSession(), DEVICE));
      expect((await run(machine.exec({ command: 'pwd' }))).stdout).to.eq(`${root}\n`);
    });

    test('a folder that is gone is reported, not replaced', async ({ expect }) => {
      const session = makeSession();
      Workspace.setHostPath(session, DEVICE, path.join(folder, 'missing'));
      const machine = await run(machineFor(session, DEVICE));
      await expect(run(machine.exec({ command: 'pwd' }))).rejects.toThrow(/does not exist/);
    });

    test('bash runs in the folder on this device', async ({ expect }) => {
      const session = makeSession();
      Workspace.setHostPath(session, DEVICE, folder);
      const result = await invoke(DevShellOperation.Bash, { script: 'pwd' }, named(session));
      expect(result.stdout).to.eq(`${folder}\n`);
    });

    test('bash called from the feed of a session runs in its folder, also when the feed names no owner', async ({
      expect,
    }) => {
      for (const owned of [true, false]) {
        const fromFeed = Effect.gen(function* () {
          const feed = yield* Database.add(Feed.make());
          const session = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
          Workspace.setHostPath(session, DEVICE, folder);
          if (!owned) {
            Obj.setParent(feed, undefined);
          }
          return Obj.getURI(feed);
        });
        const result = await invoke(DevShellOperation.Bash, { script: 'pwd' }, fromFeed);
        expect(result.stdout, `owned: ${owned}`).to.eq(`${folder}\n`);
      }
    });

    test('bash refuses to run when the folder is on another device', async ({ expect }) => {
      const session = makeSession();
      Workspace.setHostPath(session, 'another-device', folder);
      await expect(invoke(DevShellOperation.Bash, { script: 'pwd' }, named(session))).rejects.toThrow(
        /another machine/,
      );
    });

    test("bash runs in the dev server's root for a feed that has no session", async ({ expect }) => {
      const result = await invoke(DevShellOperation.Bash, { script: 'pwd' }, named(Feed.make()));
      expect(result.stdout).to.eq(`${root}\n`);
    });

    test('bash refuses to run when the session it is called from cannot be read', async ({ expect }) => {
      const missing = Effect.sync(() => Obj.getURI(makeSession()));
      await expect(invoke(DevShellOperation.Bash, { script: 'pwd' }, missing)).rejects.toThrow(/cannot be read/);
    });

    test('bash refuses to run when the owner of the feed it is called from is not available', async ({ expect }) => {
      const feed = Feed.make();
      const orphaned = named(feed).pipe(Effect.tap(() => Effect.sync(() => loseParent(feed, makeSession()))));
      await expect(invoke(DevShellOperation.Bash, { script: 'pwd' }, orphaned)).rejects.toThrow(/not available/);
    });

    test("bash refuses to run when the session's project is not available", async ({ expect }) => {
      const session = makeSession();
      const orphaned = named(session).pipe(
        Effect.tap(() => Effect.sync(() => loseParent(session, Project.make({ name: 'Gone' })))),
      );
      await expect(invoke(DevShellOperation.Bash, { script: 'pwd' }, orphaned)).rejects.toThrow(/not available/);
    });
  });

  type Conversation = Effect.Effect<ReturnType<typeof Obj.getURI>, never, Database.Service>;

  /** Saves `object` and names it as the conversation of a call. */
  const named = (object: Obj.Unknown): Conversation =>
    Database.add(object).pipe(Effect.map((saved) => Obj.getURI(saved)));

  /**
   * Loads the handler through the set the plugin contributes and validates the result against the
   * definition's output schema — the shape the model actually receives, which the handler's own types
   * do not pin down (an extra or missing optional field passes typecheck and fails at the tool call).
   */
  const invoke = <I, O>(
    definition: Operation.Definition<
      I,
      O,
      MachineService.MachineService | Process.ManagerService | Database.Service | Identity.Service
    >,
    input: I,
    conversation?: Conversation,
  ): Promise<O> =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const { handler } = yield* OperationHandlerSet.getHandler(DevShellOperationHandlerSet, definition);
        const uri = conversation && (yield* conversation);
        const annotations = Annotation.buildDictionary((dictionary) => {
          if (uri) {
            Annotation.setDictionary(dictionary, Process.SessionAnnotation, uri);
          }
        });
        const output = yield* handler(input).pipe(Effect.provide(layerCurrentProcess(annotations)));
        return yield* Schema.decodeUnknownEffect(definition.output)(output);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            machines,
            TestDatabaseLayer({ types: [Agent.Session, Feed.Feed, Project.Project] }),
            Layer.mock(Identity.Service, {
              getSnapshot: () => Option.none(),
              subscribe: () => () => {},
              getEdgeIdentity: () => Option.none(),
              getDevicesSnapshot: () => [{ key: DEVICE, current: true }],
            }),
          ),
        ),
      ),
    );

  // The host is the dev server's machine, as in a page the dev server serves.
  const machines = MachineService.layer([Effect.sync(() => DevServerMachine.provider())]);
});
