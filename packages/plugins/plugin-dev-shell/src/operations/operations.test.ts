//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import * as EffectEx from '@dxos/effect/EffectEx';

import { DevShellOperationHandlerSet } from '#operations';
import { DevServerMachine } from '#shell';
import { DevShellSkill } from '#skills';
import { DevShellOperation } from '#types';

import { type Host, startHost } from '../vite-plugin/testing.ts';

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
      realFetch(typeof input === 'string' && input.startsWith('/') ? host.path : input, init);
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

  /**
   * Loads the handler through the set the plugin contributes and validates the result against the
   * definition's output schema — the shape the model actually receives, which the handler's own types
   * do not pin down (an extra or missing optional field passes typecheck and fails at the tool call).
   */
  // The host is the dev server's machine, as in a page the dev server serves.
  const invoke = <I, O>(definition: Operation.Definition<I, O, MachineService.MachineService>, input: I): Promise<O> =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const { handler } = yield* OperationHandlerSet.getHandler(DevShellOperationHandlerSet, definition);
        const output = yield* handler(input);
        return yield* Schema.decodeUnknownEffect(definition.output)(output);
      }).pipe(Effect.provide(MachineService.layer([Effect.sync(() => DevServerMachine.provider())]))),
    );
});
