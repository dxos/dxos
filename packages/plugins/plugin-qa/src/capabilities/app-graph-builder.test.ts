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
import * as GraphNode from '@dxos/graph/GraphNode';
import * as GraphNodeMatcher from '@dxos/graph/GraphNodeMatcher';
import { AccessToken, Connection } from '@dxos/link';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';

import { createDashboardExtensions } from './app-graph-builder.ts';
import { QaConnector } from './connector.ts';

describe('the dashboards in the navigation tree', () => {
  test('appear once the space has a connection', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({ types: [AccessToken.AccessToken, Connection.Connection] })],
    });
    const client = harness.get(ClientCapabilities.Client);
    await client.waitUntilInitialized();
    await harness.invoke(ClientOperation.CreateIdentity, {});
    const space = await client.spaces.create();
    await space.waitUntilReady();

    const builder = harness.get(AppCapabilities.AppGraph);
    // Stands for the group in a space, whose node the test app does not have.
    const groupExtension = AppGraphBuilder.createExtension({
      id: 'developmentGroup',
      match: GraphNodeMatcher.whenRoot,
      connector: () =>
        Effect.succeed([
          AppGraphNode.make({
            id: GraphPath.GroupSegments.development,
            type: GraphPath.GroupTypes.development,
            data: null,
            properties: { space },
          }),
        ]),
    });
    AppGraphBuilder.addExtension(builder, await harness.runPromise(groupExtension));
    AppGraphBuilder.addExtension(builder, await harness.runPromise(createDashboardExtensions()));

    const childrenOf = async (id: string) => {
      AppGraph.expandSync(builder.graph, id, 'child');
      await AppGraphBuilder.flush(builder);
      return AppGraph.getConnections(builder.graph, id, 'child').map((node) => node.id);
    };
    const group = `${GraphNode.RootId}/${GraphPath.GroupSegments.development}`;
    await childrenOf(GraphNode.RootId);
    expect(await childrenOf(group)).toEqual([]);

    const values = { url: ' https://qa.test ', token: ' test-token\n' };
    const result = await harness.runPromise(
      QaConnector.credentialForm?.onSubmit({ values, connector: QaConnector, db: space.db }) ??
        Effect.die('The connector has no form.'),
    );
    if (result.kind !== 'complete' || !result.accessToken) {
      throw new Error('The form did not make a connection.');
    }
    expect(result.accessToken).toMatchObject({ account: 'https://qa.test', token: 'test-token' });
    space.db.add(result.accessToken);
    space.db.add(result.connection);
    await space.db.flush({ indexes: true });

    await expect.poll(() => childrenOf(group)).toEqual([`${group}/testing`]);
    expect(await childrenOf(`${group}/testing`)).toEqual([
      `${group}/testing/testing-tests`,
      `${group}/testing/testing-flows`,
      `${group}/testing/testing-demos`,
    ]);
  });
});
