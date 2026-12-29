//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Scope from 'effect/Scope';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as MachineService from '@dxos/compute/MachineService';
import { SpaceId } from '@dxos/keys';

import * as NodeMachine from './node-machine.ts';

const isRunning = (id: string): boolean => {
  try {
    process.kill(Number(id), 0);
    return true;
  } catch {
    return false;
  }
};

describe('NodeMachine', () => {
  // Real processes: the live clock, since `TestClock` would never let them exit.
  it.live(
    'runs a bash script and collects its output',
    Effect.fn(function* ({ expect }) {
      const result = yield* MachineService.exec({
        command: 'echo "$GREETING"; echo oops >&2; exit 3',
        env: { GREETING: 'hi' },
      });
      expect(result).toMatchObject({ exitCode: 3, success: false, stdout: 'hi\n', stderr: 'oops\n', timedOut: false });
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'streams a child over its standard streams',
    Effect.fn(
      function* ({ expect }) {
        const child = yield* MachineService.spawn({ command: 'cat' });
        const writer = child.stdin.getWriter();
        yield* Effect.promise(() => writer.write(new TextEncoder().encode('echo')));
        yield* Effect.promise(() => writer.close());
        const output = yield* Effect.promise(() => new Response(child.stdout).text());
        expect(output).toBe('echo');
        expect(yield* child.exited).toBe(0);
      },
      Effect.scoped,
      Effect.provide(NodeMachine.layer),
    ),
  );

  it.live(
    'a directory as the id is the host working there',
    Effect.fn(
      function* ({ expect }) {
        const directory = yield* Effect.acquireRelease(
          Effect.promise(async () => realpath(await mkdtemp(join(tmpdir(), 'dx-machine-')))),
          (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
        );
        const machine = yield* MachineService.get({ provider: MachineService.HOST_PROVIDER, id: directory });
        yield* machine.writeFile('nested/file.txt', new TextEncoder().encode('here'));
        expect((yield* machine.exec({ command: 'pwd; cat nested/file.txt' })).stdout).toBe(`${directory}\nhere`);
        expect((yield* machine.exec({ command: 'pwd', cwd: 'nested' })).stdout).toBe(`${directory}/nested\n`);
        expect((yield* machine.listFiles('.')).map(({ name }) => name)).toEqual(['nested']);
        expect((yield* machine.readFile(join(directory, 'nested/file.txt'))).bytes).toHaveLength(4);
        const child = yield* machine.spawn({ command: 'sh', args: ['-c', 'test -f file.txt'], cwd: 'nested' });
        expect(yield* child.exited).toBe(0);
      },
      Effect.scoped,
      Effect.provide(NodeMachine.layer),
    ),
  );

  it.live(
    'fails to start a command that does not exist',
    Effect.fn(function* ({ expect }) {
      const exit = yield* MachineService.spawn({ command: 'dx-no-such-command' }).pipe(Effect.scoped, Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'kills every child still running when the service is torn down',
    Effect.fn(function* ({ expect }) {
      const serviceScope = yield* Scope.make();
      const context = yield* Layer.buildWithScope(NodeMachine.layer, serviceScope);
      // Spawned into a scope that outlives the service, as a caller that forgot its child would.
      const callerScope = yield* Scope.make();
      const child = yield* MachineService.spawn({ command: 'sleep', args: ['60'] }).pipe(
        Scope.provide(callerScope),
        Effect.provide(context),
      );
      expect(isRunning(child.id)).toBe(true);

      yield* Scope.close(serviceScope, Exit.void);
      expect(yield* child.exited).toBeNull();
      expect(isRunning(child.id)).toBe(false);
      yield* Scope.close(callerScope, Exit.void);
    }),
  );

  it.live(
    'keeps a detached process past its scope and ends it with the service',
    Effect.fn(function* ({ expect }) {
      const serviceScope = yield* Scope.make();
      const context = yield* Layer.buildWithScope(NodeMachine.layer, serviceScope);
      const callerScope = yield* Scope.make();
      const child = yield* MachineService.spawn({ command: 'sleep', args: ['60'], detached: true }).pipe(
        Scope.provide(callerScope),
        Effect.provide(context),
      );
      yield* Scope.close(callerScope, Exit.void);
      expect(isRunning(child.id)).toBe(true);

      yield* Scope.close(serviceScope, Exit.void);
      expect(yield* child.exited).toBeNull();
      expect(isRunning(child.id)).toBe(false);
    }),
  );

  it.live(
    'feeds stdin to a command',
    Effect.fn(function* ({ expect }) {
      const result = yield* MachineService.exec({ command: 'cat', stdin: 'piped payload' });
      expect(result.stdout).toBe('piped payload');
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'times out a command that never reads a large stdin',
    Effect.fn(function* ({ expect }) {
      const result = yield* MachineService.exec({
        command: 'sleep 30',
        stdin: 'x'.repeat(4 * 1024 * 1024),
        timeout: 300,
      });
      expect(result).toMatchObject({ exitCode: -1, timedOut: true });
      expect(result.durationMs).toBeLessThan(5_000);
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'reports a command that runs past its timeout as not exiting on its own',
    Effect.fn(function* ({ expect }) {
      const result = yield* MachineService.exec({ command: 'sleep 60', timeout: 200 });
      expect(result.exitCode).toBe(-1);
      expect(result.success).toBe(false);
      expect(result.timedOut).toBe(true);
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'reads, writes and lists files',
    Effect.fn(function* ({ expect }) {
      const machine = yield* MachineService.host;
      const dir = join(tmpdir(), `dx-node-machine-${crypto.randomUUID()}`);
      yield* machine.writeFile(join(dir, 'a.txt'), new TextEncoder().encode('hello'));
      const { bytes, type } = yield* machine.readFile(join(dir, 'a.txt'));
      expect(new TextDecoder().decode(bytes)).toBe('hello');
      expect(type).toBe('text/plain');
      expect(yield* machine.listFiles(dir)).toEqual([{ name: 'a.txt', type: 'file', size: 5 }]);
      yield* Effect.promise(() => rm(dir, { recursive: true, force: true }));
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'lists the host and fails to create a machine without a provider that can',
    Effect.fn(function* ({ expect }) {
      expect(yield* MachineService.list()).toEqual([NodeMachine.HOST_INFO]);
      const exit = yield* MachineService.create({ spaceId: SpaceId.random(), id: 'sandbox' }).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
    }, Effect.provide(NodeMachine.layer)),
  );

  it.live(
    'a folder whose name ends in a backslash is the folder files are read from',
    Effect.fn(
      function* ({ expect }) {
        const parent = yield* Effect.promise(() => mkdtemp(join(tmpdir(), 'node-machine-')));
        yield* Effect.addFinalizer(() => Effect.promise(() => rm(parent, { recursive: true, force: true })));
        const folder = join(parent, 'odd\\');
        yield* Effect.promise(() => mkdir(folder));
        const machine = yield* MachineService.get({ provider: MachineService.HOST_PROVIDER, id: `${folder}/` });
        yield* machine.writeFile('note.txt', new TextEncoder().encode('here'));
        const { bytes } = yield* machine.readFile(join(folder, 'note.txt'));
        expect(new TextDecoder().decode(bytes)).toBe('here');
      },
      Effect.scoped,
      Effect.provide(NodeMachine.layer),
    ),
  );
});
