//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test } from 'vitest';

import { type Space } from '@dxos/client-protocol';
import { MemoryEdgeFeeds } from '@dxos/client-services/testing';
import { Fact, MemoryQuery } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EntityId } from '@dxos/keys';
import { FeedProtocol } from '@dxos/protocols';
import { SpaceMember_Role } from '@dxos/protocols/buf/dxos/halo/credentials_pb';

import { Client } from '../client/index.ts';
import { TestBuilder, performInvitation, waitForSpace } from '../testing/index.ts';

const said = (id: string, speaker: string, object: string): Fact.Fact =>
  Fact.make({
    id,
    assertion: {
      subject: { kind: 'entity', entity: speaker },
      predicate: 'stores',
      object: { kind: 'entity', entity: object },
    },
    factuality: { value: 'CT+', polarity: '+' },
    attribution: { agent: speaker, source: `mail:${id}`, generatedAtTime: new Date(0).toISOString() },
    recordedAt: new Date(0).toISOString(),
    extractor: { id: 'test', model: 'none', version: '1' },
    sourceHash: id,
  });

const factIds = async (client: Client, { id }: Space): Promise<string[]> => {
  const facts = await EffectEx.runPromise(client.memory(id).query(MemoryQuery.facts()));
  return facts.map((fact) => fact.id).sort();
};

const put = (client: Client, { id }: Space, fact: Fact.Fact) => EffectEx.runPromise(client.memory(id).put([fact]));

/** Syncs a space's facts with the relay by the space's id, whether or not the client is a member. */
const syncFacts = (client: Client, { id }: Space, direction: 'pull' | 'push') =>
  EffectEx.runPromise(
    client.services.rpc['FeedService.syncFeed']({
      spaceId: id,
      subspaceTag: FeedProtocol.WellKnownNamespaces.facts,
      // A sync covers the whole namespace, whatever feed it names.
      feedId: EntityId.random(),
      shouldPull: direction === 'pull',
      shouldPush: direction === 'push',
    }),
  );

describe('Facts shared through MemoryEdgeFeeds', () => {
  test("reach a space's members only, and a reader's own reach no one", async ({ expect }) => {
    const testBuilder = new TestBuilder();
    const feedRelay = new MemoryEdgeFeeds();
    onTestFinished(async () => {
      await testBuilder.destroy();
      await feedRelay.close();
    });
    const open = async () => {
      const client = new Client({ services: testBuilder.createLocalClientServices({ feedRelay }) });
      await client.initialize();
      onTestFinished(() => client.destroy());
      await client.halo.createIdentity();
      return client;
    };
    const [operator, agentA, agentB] = await Promise.all([open(), open(), open()]);
    const createSpace = async () => {
      const space = await operator.spaces.create();
      await space.waitUntilReady();
      return space;
    };
    const join = async (host: Space, client: Client, role: SpaceMember_Role) => {
      await Promise.all(performInvitation({ host, guest: client.spaces, options: { role } }));
      await waitForSpace(client, host.key, { ready: true });
    };
    const [spaceA, spaceB, knowledge] = [await createSpace(), await createSpace(), await createSpace()];
    await join(spaceA, agentA, SpaceMember_Role.EDITOR);
    await join(spaceB, agentB, SpaceMember_Role.EDITOR);
    await join(knowledge, agentA, SpaceMember_Role.READER);
    await join(knowledge, agentB, SpaceMember_Role.READER);

    await put(agentA, spaceA, said('fact-a', 'northbank', 'backups abroad'));
    await put(agentB, spaceB, said('fact-b', 'tallypay', 'card data'));
    await put(operator, knowledge, said('fact-general', 'the rule', 'customer data'));

    // Each agent's facts reach the operator, and the general ones reach both agents.
    const timeout = { timeout: 10_000 };
    await expect.poll(() => factIds(operator, spaceA), timeout).toEqual(['fact-a']);
    await expect.poll(() => factIds(operator, spaceB), timeout).toEqual(['fact-b']);
    await expect.poll(() => factIds(agentA, knowledge), timeout).toEqual(['fact-general']);
    await expect.poll(() => factIds(agentB, knowledge), timeout).toEqual(['fact-general']);

    // The same request succeeds for a member, so what refuses the other agent is its lack of membership.
    await syncFacts(agentB, spaceB, 'pull');
    await expect(syncFacts(agentA, spaceB, 'pull')).rejects.toThrow('Not a member of the space');

    // A reader's fact stays on its own client.
    await put(agentA, knowledge, said('fact-reader', 'northbank', 'a client secret'));
    await expect(syncFacts(agentA, knowledge, 'push')).rejects.toThrow('A reader may not write to the space');
    for (const client of [operator, agentB]) {
      await syncFacts(client, knowledge, 'pull');
      expect(await factIds(client, knowledge)).toEqual(['fact-general']);
    }
  });
});
