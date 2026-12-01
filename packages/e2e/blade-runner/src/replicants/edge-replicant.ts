//
// Copyright 2024 DXOS.org
//

import { type MessageInitShape } from '@bufbuild/protobuf';
import * as Schema from 'effect/Schema';

import { Trigger, asyncTimeout, waitForCondition } from '@dxos/async';
import { Client, Config } from '@dxos/client';
import { DeviceType, type Identity } from '@dxos/client/halo';
import { getInvocationUrl, getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import { type ConfigProto } from '@dxos/config';
import { Context } from '@dxos/context';
import { DXN, Obj, Type } from '@dxos/echo';
import { FunctionsServiceClient } from '@dxos/edge-compute';
import { bundleFunction, getScriptRuntimeUrl } from '@dxos/edge-compute/bundler';
import { invariant } from '@dxos/invariant';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as Templates from '@dxos/plugin-script/Templates';
import { FunctionRuntimeKind } from '@dxos/protocols';
import { toPublicKey } from '@dxos/protocols/buf';
import { type Runtime_Client_StorageSchema } from '@dxos/protocols/buf/dxos/config_pb';
import { type IndexConfig } from '@dxos/protocols/buf/dxos/echo/indexing_pb';
import { trace } from '@dxos/tracing';

import { type ReplicantEnv, ReplicantRegistry } from '../env/index.ts';

export class Text extends Type.makeObject<Text>(DXN.make('org.dxos.type.bladeRunner.text', '0.1.0'))(
  Schema.Struct({
    content: Schema.String,
  }),
) {}

export class EdgeReplicant {
  private _client?: Client = undefined;
  private _identity?: Identity = undefined;

  constructor(private readonly _env: ReplicantEnv) {}

  @trace.span()
  async initClient({ config, indexing }: { config: ConfigProto; indexing?: IndexConfig }): Promise<void> {
    log.trace('dxos.edge-replicant.initClient');

    // Initialize client.
    this._client = new Client({
      config: new Config(
        {
          runtime: { client: { storage: getStorageConfig(this._env) } },
        },
        config,
      ),
    });
    await this._client.initialize();

    // Set indexing config.
    if (indexing) {
      await this._client.services.services.QueryService!.setConfig(indexing, { timeout: 20_000 });
    }
  }

  async reinitializeClient({ config, indexing }: { config: ConfigProto; indexing?: IndexConfig }) {
    await this.destroyClient();
    await this.initClient({ config, indexing });
  }

  @trace.span()
  async destroyClient(): Promise<void> {
    log.trace('dxos.edge-replicant.destroyClient');
    await this._client?.destroy();
  }

  @trace.span()
  async createIdentity(): Promise<Identity> {
    invariant(this._client, 'no client');
    const identity = await this._client.halo.createIdentity();
    this._identity = identity;
    return identity;
  }

  @trace.span()
  async startAgent(): Promise<void> {
    log.trace('dxos.edge-replicant.startAgent');
    invariant(this._client, 'no client');
    const agentKey = await this.getAgentKey();
    if (agentKey) {
      log.info('agent already created', { agentKey });
      return;
    }

    await this._client.services.services.EdgeAgentService!.createAgent(null as any, { timeout: 10_000 });
    log.info('agent created');
  }

  @trace.span()
  async getAgentKey(): Promise<string | undefined> {
    invariant(this._client, 'no client');
    const agentDevice = this._client.halo.devices
      .get()
      .find((device) => device.profile?.type === DeviceType.AGENT_MANAGED);
    return toPublicKey(agentDevice?.deviceKey)?.toHex();
  }

  @trace.span()
  async createSpace({ waitForSpace = false }: { waitForSpace?: boolean } = {}): Promise<SpaceId> {
    log.info('creating space');
    invariant(this._client, 'no client');
    const agentDevice = this._client.halo.devices
      .get()
      .find((device) => device.profile?.type === DeviceType.AGENT_MANAGED);
    const agentKey = toPublicKey(agentDevice?.deviceKey)?.toHex();
    invariant(agentKey, 'no agent key');

    const response = await this._client!.edge.createSpace({ agentKey });
    log.info('space created', { response });

    if (waitForSpace) {
      await waitForCondition({
        condition: () => this._client!.spaces.get(response.spaceId as SpaceId),
        timeout: 10000,
        interval: 100,
      });
    }

    return response.spaceId as SpaceId;
  }

  @trace.span()
  async deployFunction({ source }: { source?: string } = {}): Promise<{ functionId: string; version: string }> {
    invariant(this._client, 'no client');
    invariant(this._identity, 'no identity');
    const edgeUrl = this._client.config.values.runtime?.services?.edge?.url;
    invariant(edgeUrl, 'runtime.services.edge.url is missing from the replicant client config');
    const buildResult = await bundleFunction({
      source: source ?? Templates.dataGenerator,
      runtimeUrl: getScriptRuntimeUrl(edgeUrl),
    });
    if ('error' in buildResult) {
      log.error('Bundle creation failed', { error: buildResult.error });
      throw buildResult.error ?? new Error('Bundle creation failed');
    }

    const fn = await asyncTimeout(
      FunctionsServiceClient.fromClient(this._client).deploy(Context.default(), {
        ownerUri: this._identity.did,
        name: 'test',
        version: '0.0.1',
        entryPoint: buildResult.entryPoint,
        assets: buildResult.assets,
        runtime: FunctionRuntimeKind.enums.WORKER_LOADER,
      }),
      60_000,
    );
    const functionId = getUserFunctionIdInMetadata(Obj.getMeta(fn));
    const version = Obj.getMeta(fn).version;
    invariant(functionId && version, `Function upload to ${edgeUrl} returned no id or version.`);
    log.info(`Uploaded function ${functionId}, version ${version}`);
    return { functionId, version };
  }

  @trace.span()
  async invokeFunction({
    functionId,
    spaceId,
    input,
  }: {
    functionId: string;
    spaceId: SpaceId;
    input: string;
  }): Promise<any> {
    invariant(this._client?.config?.values.runtime?.services?.edge?.url, 'Edge URL not initialized');
    const url = getInvocationUrl(functionId, this._client.config.values.runtime.services.edge.url, { spaceId });
    const response = await fetch(url, {
      method: 'POST',
      body: input,
    });

    return response.text();
  }

  @trace.span()
  async waitForReplication({ spaceId, minDocuments }: { spaceId: SpaceId; minDocuments?: number }) {
    log.info('waiting for replication', { spaceId, minDocuments });
    invariant(this._client, 'no client');
    const space = this._client!.spaces.get(spaceId);
    invariant(space, 'space not found');

    const replicationIsDone = new Trigger();
    let lastDifferentDocuments: number = Infinity;
    const unsub = space.internal.db.subscribeToAutomergeSyncState(Context.default(), (state) => {
      if (
        state.peers?.length === 1 &&
        state.peers[0].differentDocuments === 0 &&
        state.peers[0].missingOnLocal === 0 &&
        state.peers[0].missingOnRemote === 0 &&
        state.peers[0].localDocumentCount >= (minDocuments ?? 0)
      ) {
        log.info('replication is done', { state, time: Date.now() });
        replicationIsDone.wake();
      }
      if (state.peers?.length === 1 && lastDifferentDocuments - state.peers[0].differentDocuments > 100) {
        log.info('sync state', { state, time: Date.now() });
        lastDifferentDocuments = state.peers[0].differentDocuments;
      }
    });

    await replicationIsDone.wait({ timeout: 300_000 });
    unsub();
  }
}

ReplicantRegistry.instance.register(EdgeReplicant);

const getStorageConfig = (env: ReplicantEnv): MessageInitShape<typeof Runtime_Client_StorageSchema> => ({
  persistent: true,
  dataRoot: env.params.outDir,
});
