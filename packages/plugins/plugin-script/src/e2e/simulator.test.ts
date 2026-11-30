//
// Copyright 2025 DXOS.org
//

import * as Record from 'effect/Record';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { FunctionWorker } from '@dxos/functions-simulator-cloudflare';
import { invariant } from '@dxos/invariant';
import { ErrorCodec } from '@dxos/protocols';

import { LEGACY_TEMPLATE_IDS, templates } from '../templates/index.ts';
import { type ScriptRuntime, bundleScript, openScriptRuntime } from './runtime.ts';

describe('Script runtime', { tags: ['functions-e2e'] }, () => {
  let runtime: ScriptRuntime;
  beforeAll(async () => {
    runtime = await openScriptRuntime();
  });
  afterAll(async () => {
    await runtime?.[Symbol.asyncDispose]();
  });

  test.each(templates.filter(({ id }) => !LEGACY_TEMPLATE_IDS.has(id)))(
    'bundles the $name template',
    { timeout: 120_000 },
    async ({ source }) => {
      const result = await bundleScript(runtime, source);
      expect(result.assets[result.entryPoint]).toBeDefined();
    },
  );

  test('runs a bundled script in a worker', { timeout: 120_000 }, async () => {
    const ping = templates.find(({ id }) => id === 'com.example.operation.script.ping');
    invariant(ping);
    const result = await bundleScript(runtime, ping.source);

    await using worker = new FunctionWorker({
      mainModule: result.entryPoint,
      modules: Record.map(result.assets, (contents, filename) => ({
        contents: new Uint8Array(contents),
        contentType: filename.endsWith('.wasm') ? 'application/wasm' : 'application/javascript',
      })),
    });

    const output = await worker.invoke({ message: 'hello' });
    if (output._kind === 'error') {
      throw ErrorCodec.decode(output.error);
    }
    expect(output.result).toEqual({ message: 'hello' });
  });
});
