//
// Copyright 2025 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { Client } from '@dxos/client';
import { configPreset } from '@dxos/config';
import { Context } from '@dxos/context';
import { FunctionsServiceClient } from '@dxos/edge-compute';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { bindTestAccount } from '@dxos/plugin-client/testing';
import { FunctionRuntimeKind } from '@dxos/protocols';

import { templates } from '../templates/index.ts';
import { bundleScript, openScriptRuntime } from './runtime.ts';

// Production is absent: function upload needs an account, and its Hub refuses the test-account hatch.
const EDGE_ENVIRONMENTS = ['local', 'dev', 'preview'] as const;

/** The EDGE environment to deploy to: `DX_EDGE_ENV`, else `dev`. */
const edge = EDGE_ENVIRONMENTS.find((environment) => environment === process.env.DX_EDGE_ENV) ?? 'dev';

describe('Script deployment', { tags: ['functions-e2e'] }, () => {
  test(`deploys the Ping template to EDGE (${edge}) and invokes it`, { timeout: 180_000 }, async () => {
    await using runtime = await openScriptRuntime();
    await using client = await new Client({ config: configPreset({ edge }) }).initialize();
    await client.halo.createIdentity();
    const identity = client.halo.identity.get();
    invariant(identity, 'Identity not available.');
    const edgeUrl = client.config.values.runtime?.services?.edge?.url;
    invariant(edgeUrl);
    // One fixed alias: each run rebinds the same account row rather than adding one.
    await EffectEx.runPromise(
      bindTestAccount(client, {
        hubUrl: new URL('hub/', edgeUrl.replace(/\/*$/, '/')).href,
        email: 'test+script-deploy-e2e@dxos.org',
      }),
    );

    // Deploy as Composer does: the browser bundler against the vendored runtime, run by EDGE's worker loader.
    const ping = templates.find(({ id }) => id === 'com.example.operation.script.ping');
    invariant(ping);
    const bundle = await bundleScript(runtime, ping.source);
    const functions = FunctionsServiceClient.fromClient(client);
    const fn = await functions.deploy(Context.default(), {
      ownerUri: identity.did,
      version: '0.0.1',
      entryPoint: bundle.entryPoint,
      assets: bundle.assets,
      runtime: FunctionRuntimeKind.enums.WORKER_LOADER,
    });

    const result = await functions.invoke(Context.default(), fn, { message: 'hello' });
    expect(result).toEqual({ message: 'hello' });
  });
});
