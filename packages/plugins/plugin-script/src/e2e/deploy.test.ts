//
// Copyright 2025 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import { createEdgeIdentity } from '@dxos/client/edge';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { configPreset } from '@dxos/config';
import { Context } from '@dxos/context';
import { Obj, Query, Ref } from '@dxos/echo';
import { HubHttpClient } from '@dxos/edge-client';
import { FunctionsServiceClient } from '@dxos/edge-compute';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { ClientPlugin, bindTestAccount, initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as ScriptPlugin from '#meta';
import { ScriptOperation } from '#types';

import { deployScript } from '../util/index.ts';
import { openScriptRuntime } from './runtime.ts';

const FOREX_TEMPLATE_ID = 'com.example.operation.script.forex';

// RoutinePlugin registers the `Operation.PersistentOperation` schema that a deploy stores, as it does in Composer.
const plugins = () => [
  ClientPlugin.make({ config: configPreset({ edge: 'preview' }) }),
  SpacePlugin.make({}),
  RoutinePlugin.make(),
  ScriptPlugin.make(),
];

await Harness.preload({ plugins: plugins() });

describe('Script deployment', { tags: ['functions-e2e'] }, () => {
  test('creates the Forex script, deploys it to EDGE preview and invokes it', { timeout: 180_000 }, async () => {
    await using runtime = await openScriptRuntime();
    await using harness = await Harness.createComposerTestApp({ plugins: plugins() });
    const client = harness.get(ClientCapabilities.Client);
    const { identity, defaultSpace } = await EffectEx.runPromise(initializeIdentity(client));

    // Function upload needs an account; the preview Hub grants one to `test+*@dxos.org`.
    const edgeUrl = client.config.values.runtime?.services?.edge?.url;
    invariant(edgeUrl);
    const hubUrl = new URL('hub/', edgeUrl.replace(/\/*$/, '/')).href;
    await EffectEx.runPromise(bindTestAccount(client, { hubUrl }));
    const hub = new HubHttpClient(hubUrl);
    hub.setIdentity(createEdgeIdentity(client));
    // Deleting the account makes EDGE delete everything the identity owns, the deployed function included.
    await using _account = {
      [Symbol.asyncDispose]: async () => {
        const { deleted } = await hub.deleteAccount(new Context());
        invariant(deleted, 'Hub did not delete the test account.');
      },
    };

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
      runtimeUrl: runtime.url,
      script,
    });
    if (!deployed.success) {
      throw deployed.error ?? new Error('Deploy failed.');
    }

    const [fn] = await defaultSpace.db
      .query(Query.type(Operation.PersistentOperation, { source: Ref.make(script) }))
      .run();
    invariant(fn);
    const rate = await FunctionsServiceClient.fromClient(client).invoke(Context.default(), fn, {
      from: 'usd',
      to: 'eur',
    });
    expect(Number(rate)).toBeGreaterThan(0);
  });
});
