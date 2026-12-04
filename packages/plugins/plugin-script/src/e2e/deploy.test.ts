//
// Copyright 2025 DXOS.org
//

import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import { Client } from '@dxos/client';
import { createEdgeIdentity } from '@dxos/client/edge';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { configPreset } from '@dxos/config';
import { Context } from '@dxos/context';
import { Obj, Query, Ref } from '@dxos/echo';
import { HubHttpClient } from '@dxos/edge-client';
import { FunctionsServiceClient } from '@dxos/edge-compute';
import { getScriptRuntimeUrl } from '@dxos/edge-compute/bundler';
import { bundleFunction } from '@dxos/edge-compute/native';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { ClientPlugin, bindTestAccount, initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as Harness from '@dxos/plugin-testing/Harness';
import { FunctionRuntimeKind } from '@dxos/protocols';

import * as ScriptPlugin from '#meta';
import { ScriptOperation } from '#types';

import { deployScript } from '../util/index.ts';

// Production is absent: its Hub refuses the `test+*@dxos.org` hatch that function upload needs.
const EDGE_ENVIRONMENTS = ['dev', 'preview'] as const;

/** Whether an EDGE environment serves the script runtime the browser deploy bundles against. */
const servesScriptRuntime = async (environment: (typeof EDGE_ENVIRONMENTS)[number]): Promise<boolean> => {
  const edgeUrl = configPreset({ edge: environment }).values.runtime?.services?.edge?.url;
  invariant(edgeUrl);
  const response = await fetch(`${getScriptRuntimeUrl(edgeUrl)}@dxos/keys.js`, { method: 'HEAD' });
  return response.ok;
};

/**
 * The EDGE environment to deploy to: `DX_EDGE_ENV`, else `dev`, or `preview` while `dev` does not serve the script
 * runtime, since every bundle the browser deploys is built against it.
 */
const edge =
  EDGE_ENVIRONMENTS.find((environment) => environment === process.env.DX_EDGE_ENV) ??
  ((await servesScriptRuntime('dev')) ? 'dev' : 'preview');
if (edge === 'preview' && process.env.DX_EDGE_ENV === undefined) {
  log.warn('dev EDGE does not serve the script runtime; deploying to preview');
}

const FOREX_TEMPLATE_ID = 'com.example.operation.script.forex';
const FOREX_SOURCE = fileURLToPath(new URL('../templates/forex.ts', import.meta.url));
const FOREX_INPUT = { from: 'usd', to: 'eur' };

/**
 * Binds the client's identity to a throwaway Hub account, which function upload needs.
 * Disposing deletes the account, and EDGE then deletes everything the identity owns, the uploaded function included.
 */
const bindDisposableAccount = async (client: Client): Promise<AsyncDisposable> => {
  const edgeUrl = client.config.values.runtime?.services?.edge?.url;
  invariant(edgeUrl);
  const hubUrl = new URL('hub/', edgeUrl.replace(/\/*$/, '/')).href;
  await EffectEx.runPromise(bindTestAccount(client, { hubUrl }));
  const hub = new HubHttpClient(hubUrl);
  hub.setIdentity(createEdgeIdentity(client));
  return {
    [Symbol.asyncDispose]: async () => {
      const { deleted } = await hub.deleteAccount(new Context());
      invariant(deleted, 'Hub did not delete the test account.');
    },
  };
};

// RoutinePlugin registers the `Operation.PersistentOperation` schema that a deploy stores, as it does in Composer.
const plugins = () => [
  ClientPlugin.make({ config: configPreset({ edge }) }),
  SpacePlugin.make({}),
  RoutinePlugin.make(),
  ScriptPlugin.make(),
];

await Harness.preload({ plugins: plugins() });

describe('Forex deployment', { tags: ['functions-e2e'] }, () => {
  test(`CLI: bundles every import in place and deploys to EDGE (${edge})`, { timeout: 60_000 }, async () => {
    await using client = await new Client({ config: configPreset({ edge }) }).initialize();
    const identity = await client.halo.createIdentity();
    await using _account = await bindDisposableAccount(client);

    // The same calls as `dx function deploy --runtime worker-loader`.
    const bundle = await bundleFunction({ entryPoint: FOREX_SOURCE });
    const functions = FunctionsServiceClient.fromClient(client);
    const fn = await functions.deploy(Context.default(), {
      ownerUri: identity.did,
      name: 'forex',
      version: '0.0.1',
      entryPoint: bundle.entryPoint,
      assets: bundle.assets,
      runtime: FunctionRuntimeKind.enums.WORKER_LOADER,
    });

    const rate = await functions.invoke(Context.default(), fn, FOREX_INPUT);
    expect(Number(rate)).toBeGreaterThan(0);
  });

  test(
    `Browser: bundles against EDGE's script runtime and deploys to EDGE (${edge})`,
    { timeout: 60_000 },
    async () => {
      await using harness = await Harness.createComposerTestApp({ plugins: plugins() });
      const client = harness.get(ClientCapabilities.Client);
      const { identity, defaultSpace } = await EffectEx.runPromise(initializeIdentity(client));
      await using _account = await bindDisposableAccount(client);

      // The same calls as Composer's create-and-deploy flow (`useCreateAndDeployScriptTemplates`).
      const { invokePromise } = harness.get(Capabilities.OperationInvoker);
      const created = await invokePromise(ScriptOperation.CreateScript, { initialTemplateId: FOREX_TEMPLATE_ID });
      const script = created.data?.object;
      invariant(Obj.instanceOf(Script.Script, script));
      await invokePromise(SpaceOperation.AddObject, { object: script }, { spaceId: defaultSpace.id });
      const deployed = await deployScript({
        db: defaultSpace.db,
        getEdgeHttpClient: () => client.edge.http,
        ownerDid: identity.did,
        script,
      });
      if (!deployed.success) {
        throw deployed.error ?? new Error('Deploy failed.');
      }

      const [fn] = await defaultSpace.db
        .query(Query.type(Operation.PersistentOperation, { source: Ref.make(script) }))
        .run();
      invariant(fn);
      const rate = await FunctionsServiceClient.fromClient(client).invoke(Context.default(), fn, FOREX_INPUT);
      expect(Number(rate)).toBeGreaterThan(0);
    },
  );
});
