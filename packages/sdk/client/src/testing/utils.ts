//
// Copyright 2023 DXOS.org
//

import { create } from '@bufbuild/protobuf';

import { Trigger } from '@dxos/async';
import { type Space } from '@dxos/client-protocol';
import { type ServiceStack } from '@dxos/client-services';
import type { Config } from '@dxos/config';
import { type Context } from '@dxos/context';
import { type PublicKey } from '@dxos/keys';
import { ProfileDocumentSchema } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { isNode, range } from '@dxos/util';

import { Client } from '../client/index.ts';
import { TestBuilder } from './test-builder.ts';

type Options = {
  timeout?: number;
  ready?: boolean;
};

export const waitForSpace = async (
  client: Client,
  spaceKey: PublicKey,
  // The space arrives over the `querySpaces` stream, so the wait spans a full RPC round trip —
  // a sub-second budget times out under a loaded CI shard rather than on a real failure.
  { timeout = 5_000, ready }: Options = {},
): Promise<Space> => {
  let space = client.spaces.get(spaceKey);

  if (!space) {
    const spaceTrigger = new Trigger<Space>();
    const sub = client.spaces.subscribe(() => {
      const space = client.spaces.get(spaceKey);
      if (space) {
        sub.unsubscribe();
        spaceTrigger.wake(space);
      }
    });
    space = await spaceTrigger.wait({ timeout });
  }

  if (ready) {
    await space.waitUntilReady();
  }

  return space;
};

export type CreateInitializedClientsOptions = {
  config?: Config;
  storage?: boolean;
  serviceConfig?: { fastPeerPresenceUpdate?: boolean; feedRelay?: ServiceStack.FeedRelay };
};

export const createInitializedClientsWithContext = async (
  ctx: Context,
  count: number,
  options?: CreateInitializedClientsOptions,
): Promise<Client[]> => {
  const testBuilder = new TestBuilder(options?.config);

  // When storage is requested, allocate a unique SQLite file per client so
  // each peer's data persists independently across destroy/initialize cycles.
  const sqlitePaths = options?.storage
    ? range(count, () => `/tmp/dxos-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`)
    : [];

  if (sqlitePaths.length > 0) {
    ctx.onDispose(async () => {
      if (isNode()) {
        const { rmSync } = await import('node:fs');
        for (const path of sqlitePaths) {
          rmSync(path, { force: true });
        }
      }
    });
  }

  const clients = range(
    count,
    (index) =>
      new Client({
        config: options?.config,
        services: testBuilder.createLocalClientServices({
          ...options?.serviceConfig,
          ...(sqlitePaths.length > 0 ? { sqlitePath: sqlitePaths[index] } : {}),
        }),
      }),
  );
  const initialized = await Promise.all(
    clients.map(async (client, index) => {
      await client.initialize();
      await client.halo.createIdentity(create(ProfileDocumentSchema, { displayName: `Peer ${index}` }));
      return client;
    }),
  );
  ctx.onDispose(() => Promise.all(initialized.map((c) => c.destroy())));
  return initialized;
};
