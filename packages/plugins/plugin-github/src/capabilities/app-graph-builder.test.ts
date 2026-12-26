//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { Obj, Ref } from '@dxos/echo';
import * as GraphNode from '@dxos/graph/GraphNode';
import * as GraphNodeMatcher from '@dxos/graph/GraphNodeMatcher';
import { AccessToken, Connection } from '@dxos/link';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { PullRequest } from '@dxos/types';

import { GITHUB_PROVIDER_ID, GITHUB_SOURCE } from '../constants.ts';
import { createPullRequestsExtensions } from './app-graph-builder.ts';

const setup = async () => {
  const harness = await Harness.createComposerTestApp({
    plugins: [ClientPlugin.make({ types: [AccessToken.AccessToken, Connection.Connection, PullRequest.PullRequest] })],
  });
  const client = harness.get(ClientCapabilities.Client);
  await client.waitUntilInitialized();
  await harness.invoke(ClientOperation.CreateIdentity, {});
  const space = await client.spaces.create();
  await space.waitUntilReady();

  const builder = harness.get(AppCapabilities.AppGraph);
  // Stands for the space's node, which the test app does not have.
  const spaceNode = AppGraphBuilder.createExtension({
    id: 'space',
    match: GraphNodeMatcher.whenRoot,
    connector: () =>
      Effect.succeed([AppGraphNode.make({ id: space.id, type: 'org.dxos.type.space', data: space, properties: {} })]),
  });
  AppGraphBuilder.addExtension(builder, await harness.runPromise(spaceNode));
  AppGraphBuilder.addExtension(builder, await harness.runPromise(createPullRequestsExtensions()));

  const childrenOf = async (id: string) => {
    AppGraph.expandSync(builder.graph, id, 'child');
    await AppGraphBuilder.flush(builder);
    return AppGraph.getConnections(builder.graph, id, 'child').map((node) => node.id);
  };
  const spacePath = `${GraphNode.RootId}/${space.id}`;
  const group = `${spacePath}/${GraphPath.GroupSegments.development}`;
  await childrenOf(GraphNode.RootId);
  return { harness, builder, space, childrenOf, spacePath, group };
};

describe('the pull requests page in the navigation tree', () => {
  test('appears once the space holds a pull request', async ({ expect }) => {
    const { harness, space, childrenOf, spacePath, group } = await setup();
    await using _ = harness;
    expect(await childrenOf(spacePath)).toEqual([group]);
    expect(await childrenOf(group)).toEqual([]);

    space.db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number: 1, title: 'Test', state: 'open' }));
    await space.db.flush({ indexes: true });
    await expect.poll(() => childrenOf(group)).toEqual([`${group}/pull-requests`]);
  });

  test('appears once the space has a GitHub connection', async ({ expect }) => {
    const { harness, space, childrenOf, spacePath, group } = await setup();
    await using _ = harness;
    await childrenOf(spacePath);
    const accessToken = space.db.add(Obj.make(AccessToken.AccessToken, { source: GITHUB_SOURCE, token: 'test' }));
    space.db.add(
      Obj.make(Connection.Connection, { connectorId: GITHUB_PROVIDER_ID, accessToken: Ref.make(accessToken) }),
    );
    await space.db.flush({ indexes: true });
    await expect.poll(() => childrenOf(group)).toEqual([`${group}/pull-requests`]);
  });

  test('shares the group with another plugin that contributes it', async ({ expect }) => {
    const { harness, builder, childrenOf, spacePath, group } = await setup();
    await using _ = harness;
    const other = (await harness.runPromise(createPullRequestsExtensions()))
      .flat()
      .map((extension) => ({ ...extension, id: `other.${extension.id}` }));
    AppGraphBuilder.addExtension(builder, other);
    await expect.poll(() => childrenOf(spacePath)).toEqual([group]);
  });
});
