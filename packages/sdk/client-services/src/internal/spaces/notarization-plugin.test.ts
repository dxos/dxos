//
// Copyright 2023 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { describe, expect, onTestFinished, test, vi } from 'vitest';

import { Context } from '@dxos/context';
import { CredentialGenerator } from '@dxos/credentials';
import { EdgeHttpClient } from '@dxos/edge-client';
import { MockHypercoreWriter } from '@dxos/feed-store/testing';
import { Keyring } from '@dxos/keyring';
import { SpaceId } from '@dxos/keys';
import { type LogConfig, type LogEntry, LogLevel, log } from '@dxos/log';
import { EdgeCallFailedError, FeedProtocol } from '@dxos/protocols';
import { Runtime_Client_EdgeFeaturesSchema } from '@dxos/protocols/buf/dxos/config_pb';
import { type Credential } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { AdmittedFeed_Designation } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { TestBuilder, type TestConnection, TestPeer } from '@dxos/teleport/testing';

import { NotarizationPlugin, type NotarizationPluginProps } from './notarization-plugin.ts';

class TestAgent extends TestPeer {
  private readonly _ctx = new Context();

  feed = new MockHypercoreWriter<Credential>();
  notarizationPlugin: NotarizationPlugin;

  constructor(params: NotarizationPluginProps) {
    super();
    this.notarizationPlugin = new NotarizationPlugin(params);
    this.feed.written.on(this._ctx, async ([credential]) => {
      log('written to feed', { credential });
      await this.notarizationPlugin.processCredential(credential);
    });
  }

  enableWriting(): void {
    this.notarizationPlugin.setWriter(this.feed);
  }

  protected override onOpen(connection: TestConnection): Promise<void> {
    log('onOpen');
    connection.teleport.addExtension('dxos.mesh.teleport.notarization', this.notarizationPlugin.createExtension());
    return super.onOpen(connection);
  }

  override async destroy(): Promise<void> {
    await this._ctx.dispose();
    await super.destroy();
    await this.notarizationPlugin.close();
  }
}

describe('NotarizationPlugin', () => {
  test('notarize single credential', async () => {
    const testBuilder = new TestBuilder();
    onTestFinished(() => testBuilder.destroy());

    const params = { spaceId: SpaceId.random() };

    // peer0 is there to test retries.
    const [_peer0, peer1, peer2] = await testBuilder.createPeers({ factory: () => new TestAgent(params) });
    peer1.enableWriting();

    peer1.feed.written.on(async ([credential]) => {
      log('mock replication', { credential });
      await peer2.feed.write(credential);
    });

    await testBuilder.connect(_peer0, peer2);

    const keyring = new Keyring();
    const generator = new CredentialGenerator(keyring, await keyring.createKey(), await keyring.createKey());
    const credential = await generator.createFeedAdmission(
      await keyring.createKey(),
      await keyring.createKey(),
      AdmittedFeed_Designation.CONTROL,
    );

    const notarized = peer2.notarizationPlugin.notarize({
      credentials: [credential],
    });

    await testBuilder.connect(peer1, peer2);
    await notarized;

    expect(peer1.feed.messages.map((c) => c.id)).to.deep.eq([credential.id]);
    expect(peer2.feed.messages.map((c) => c.id)).to.deep.eq([credential.id]);
  });

  describe('edge polling', () => {
    const pollingInterval = 1_000;

    const openPolling = async (error: EdgeCallFailedError) => {
      vi.useFakeTimers();
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const spaceId = SpaceId.random();
      const edgeClient = new EdgeHttpClient('http://localhost');
      const getCredentials = vi.spyOn(edgeClient, 'getCredentialsForNotarization').mockRejectedValue(error);
      const errors: string[] = [];
      onTestFinished(
        log.addProcessor((_config: LogConfig, entry: LogEntry) => {
          if (entry.level === LogLevel.ERROR) {
            errors.push(entry.message ?? '');
          }
        }),
      );
      const plugin = new NotarizationPlugin({
        spaceId,
        edgeClient,
        edgeFeatures: create(Runtime_Client_EdgeFeaturesSchema, { feedReplicator: true }),
        activeEdgePollingInterval: pollingInterval,
      });
      plugin.setWriter(new MockHypercoreWriter<Credential>());
      plugin.setActiveEdgePollingEnabled(true);
      await plugin.open();
      onTestFinished(async () => {
        await plugin.close();
      });
      return { plugin, getCredentials, errors };
    };

    test('stops for good once edge reports the space deleted, without logging an error', async () => {
      const { plugin, getCredentials, errors } = await openPolling(
        new EdgeCallFailedError({
          message: 'space deleted',
          status: 410,
          data: { type: FeedProtocol.ErrorCode.SPACE_DELETED },
        }),
      );
      await vi.advanceTimersByTimeAsync(pollingInterval);
      const calls = getCredentials.mock.calls.length;
      expect(calls).toBeGreaterThan(0);

      // The agent manager re-enables polling whenever a space changes.
      plugin.setActiveEdgePollingEnabled(true);
      await vi.advanceTimersByTimeAsync(5 * pollingInterval);
      expect(getCredentials.mock.calls.length).toBe(calls);
      expect(errors).toEqual([]);
    });

    test('continues after a failure that may pass', async () => {
      const { getCredentials } = await openPolling(new EdgeCallFailedError({ message: 'unavailable', status: 503 }));
      await vi.advanceTimersByTimeAsync(5 * pollingInterval);
      expect(getCredentials.mock.calls.length).toBeGreaterThanOrEqual(5);
    });
  });
});
