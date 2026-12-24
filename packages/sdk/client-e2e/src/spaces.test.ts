//
// Copyright 2021 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';
import { describe, expect, onTestFinished, test, vi } from 'vitest';

import { Trigger, asyncTimeout, latch } from '@dxos/async';
import { Client } from '@dxos/client';
import { type Space, SpaceProperties } from '@dxos/client-protocol';
import { SpacesContract } from '@dxos/client-services';
import { performInvitation } from '@dxos/client-services/testing';
import { SpaceState, getSpace, importSpace } from '@dxos/client/echo';
import { SpacesService } from '@dxos/client/halo';
import {
  type CreateInitializedClientsOptions,
  TestBuilder,
  TestSchema,
  createInitializedClientsWithContext,
  testSpaceAutomerge,
  waitForSpace,
} from '@dxos/client/testing';
import { Context } from '@dxos/context';
import { Feed, Filter, Obj, Query, Ref, Scope, Type } from '@dxos/echo';
import { DatabaseImpl, Serializer } from '@dxos/echo-client';
import { getObjectCore } from '@dxos/echo-client/testing';
import { type DatabaseDirectory, EncodedReference } from '@dxos/echo-protocol';
import { TestSchema as TestSchema$ } from '@dxos/echo/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { HypercoreStoreService } from '@dxos/feed-store';
import { invariant } from '@dxos/invariant';
import { DXN, SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { toPublicKey, unpackJson } from '@dxos/protocols/buf';
import { MembershipPolicy } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { ProfileDocumentSchema } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { type GossipMessage } from '@dxos/protocols/buf/dxos/mesh/teleport/gossip_pb';
import { range } from '@dxos/util';

describe('Spaces', () => {
  test('no default space after identity creation', async () => {
    const [client] = await createInitializedClients(1, { storage: true });

    expect(client.spaces.get()).to.have.length(0);
  });

  test('creates a space', async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    // TODO(burdon): Extend basic queries.
    const space = await client.spaces.create();
    await testSpaceAutomerge(expect, space.db);

    expect(SpaceId.isValid(space.id)).to.be.true;
    expect(space.members.get()).to.be.length(1);

    // Get by id.
    expect(client.spaces.get(space.id) === space).to.be.true;

    // Get by key.
    expect(client.spaces.get(space.key) === space).to.be.true;
  });

  test('creates a space whose database opens only after a long stall', async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    const openStarted = new Trigger();
    const openReleased = new Trigger();
    const open = DatabaseImpl.prototype.open;
    const openSpy = vi.spyOn(DatabaseImpl.prototype, 'open').mockImplementationOnce(async function (
      this: DatabaseImpl,
      ctx,
    ) {
      openStarted.wake();
      await openReleased.wait();
      return open.call(this, ctx);
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
      openSpy.mockRestore();
    });

    const created = client.spaces.create({ name: 'Stalled' });
    await openStarted.wait();
    await vi.advanceTimersByTimeAsync(10_000);
    openReleased.wake();

    const space = await created;
    expect(space.properties.name).toEqual('Stalled');
  });

  test('create rejects with the error when the space database fails to open', async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    const error = new Error('Database open failed.');
    const openSpy = vi.spyOn(DatabaseImpl.prototype, 'open').mockRejectedValueOnce(error);
    onTestFinished(() => openSpy.mockRestore());

    await expect(client.spaces.create()).rejects.toBe(error);
  });

  const openSpaceWhoseDatabaseFailsOnce = async (error: Error) => {
    const testBuilder = new TestBuilder();
    onTestFinished(() => testBuilder.destroy());
    const host = testBuilder.createClientServicesHost();
    await host.open(new Context());
    onTestFinished(() => host.close(Context.default()));

    const [creator, creatorServer] = testBuilder.createClientServer(host);
    void creatorServer.open();
    await creator.initialize();
    await creator.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'test-user' }));
    const { id: spaceId } = await creator.spaces.create();
    await creator.destroy();
    await creatorServer.close();

    const open = DatabaseImpl.prototype.open;
    let attempts = 0;
    const openSpy = vi.spyOn(DatabaseImpl.prototype, 'open').mockImplementation(async function (
      this: DatabaseImpl,
      ctx,
    ) {
      if (this.spaceId === spaceId && attempts++ === 0) {
        throw error;
      }
      return open.call(this, ctx);
    });
    onTestFinished(() => openSpy.mockRestore());

    const [client, server] = testBuilder.createClientServer(host);
    void server.open();
    onTestFinished(() => server.close());
    await client.initialize();
    onTestFinished(() => client.destroy());

    await expect.poll(() => attempts).toBeGreaterThan(0);
    const space = client.spaces.get().find((space) => space.id === spaceId);
    invariant(space);
    await expect(space.waitUntilReady()).rejects.toBe(error);
    return space;
  };

  test('a space whose database failed to open initializes again while it stays ready', async () => {
    const space = await openSpaceWhoseDatabaseFailsOnce(new Error('Database open failed.'));
    await expect.poll(() => space.isOpen, { timeout: 10_000 }).toBe(true);
    await space.waitUntilReady();
  });

  test('a space whose database failed to open initializes again when it returns to ready', async () => {
    const space = await openSpaceWhoseDatabaseFailsOnce(new Error('Database open failed.'));

    // Closing and reopening returns the space to ready, which starts initialization over.
    await space.close();
    await space.open();
    await expect.poll(() => space.state.get(), { timeout: 10_000 }).toBe(SpaceState.SPACE_READY);
    await space.waitUntilReady();
  });

  /** Two clients of one host, where the second opens the space on an older root that links no space properties. */
  const openSpaceOnRootWithoutProperties = async () => {
    const testBuilder = new TestBuilder();
    onTestFinished(() => testBuilder.destroy());
    const host = testBuilder.createClientServicesHost();
    await host.open(new Context());
    onTestFinished(() => host.close(Context.default()));

    const [creator, creatorServer] = testBuilder.createClientServer(host);
    void creatorServer.open();
    onTestFinished(() => creatorServer.close());
    await creator.initialize();
    onTestFinished(() => creator.destroy());
    await creator.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'test-user' }));
    const creatorSpace = await creator.spaces.create({ name: 'Epoch' });
    await creatorSpace.db.flush();
    const creatorDb = creatorSpace.db;
    invariant(creatorDb instanceof DatabaseImpl);
    const root = creatorDb.getSpaceRootDocHandle();
    const { version, access } = root.doc();
    const olderRoot = creatorDb._repo.create<DatabaseDirectory>({ version, access, objects: {}, links: {} });
    await creatorDb._repo.flush();
    const olderRootUrl = olderRoot.url;
    invariant(olderRootUrl);

    const setSpaceRoot = DatabaseImpl.prototype.setSpaceRoot;
    let opened = 0;
    const rootSpy = vi.spyOn(DatabaseImpl.prototype, 'setSpaceRoot').mockImplementation(async function (
      this: DatabaseImpl,
      rootUrl,
    ) {
      if (rootUrl !== root.url) {
        return setSpaceRoot.call(this, rootUrl);
      }
      opened++;
      return setSpaceRoot.call(this, olderRootUrl);
    });
    onTestFinished(() => rootSpy.mockRestore());

    const [client, server] = testBuilder.createClientServer(host);
    void server.open();
    onTestFinished(() => server.close());
    await client.initialize();
    await expect.poll(() => opened).toBeGreaterThan(0);
    const space = client.spaces.get(creatorSpace.id);
    invariant(space);
    // The older root never makes the space ready on its own.
    await expect(asyncTimeout(space.waitUntilReady(), 500)).rejects.toThrow();
    return { creatorSpace, client, space };
  };

  test('a space opened on an older root becomes ready once a newer root links its properties', async () => {
    const { creatorSpace, client, space } = await openSpaceOnRootWithoutProperties();
    onTestFinished(() => client.destroy());

    const migration = await creatorSpace.db.beginMigration();
    await EffectEx.runPromise(migration.commit());

    await asyncTimeout(space.waitUntilReady(), 5_000);
    expect(space.properties.name).toEqual('Epoch');
  });

  test('a client is destroyed while one of its spaces still waits for its properties', async () => {
    const { client } = await openSpaceOnRootWithoutProperties();
    await asyncTimeout(client.destroy(), 5_000);
  });

  // TODO(dmaretskyi): Test suit for different conditions/storages.
  test.skip('creates a space on webfs', async () => {
    const testBuilder = new TestBuilder();
    // testBuilder.storage = createStorage({ type: StorageType.WEBFS });

    const host = testBuilder.createClientServicesHost();
    await host.open(new Context());
    onTestFinished(() => host.close(Context.default()));
    const [client, server] = testBuilder.createClientServer(host);
    void server.open();
    onTestFinished(() => server.close());
    await client.initialize();
    onTestFinished(() => client.destroy());

    await client.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'test-user' }));

    // TODO(burdon): Extend basic queries.
    const space = await client.spaces.create();
    await testSpaceAutomerge(expect, space.db);

    expect(space.members.get()).to.be.length(1);
  });

  test('creates a space re-opens the client', async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    let objectId: string;
    {
      const space = await client.spaces.create();
      ({ objectId } = await testSpaceAutomerge(expect, space.db));
      expect(space.members.get()).to.be.length(1);
      await space.db.flush();
    }
    await client.destroy();

    await client.initialize();

    {
      // TODO(dmaretskyi): Replace with helper?.
      const spaceTrigger = new Trigger<Space>();
      if (client.spaces.get()[0]) {
        spaceTrigger.wake(client.spaces.get()[0]);
      }
      client.spaces.subscribe(() => {
        if (client.spaces.get()[0]) {
          spaceTrigger.wake(client.spaces.get()[0]);
        }
      });
      const space = await spaceTrigger.wait({ timeout: 500 });

      expect(SpaceId.isValid(space.id)).to.be.true;
      await space.waitUntilReady();

      const obj = await space.db.query(Filter.id(objectId)).first();
      expect(obj).to.exist;
    }

    await client.destroy();
  });

  test('post and listen to messages', { timeout: 60_000 }, async () => {
    const [client1, client2] = await createInitializedClients(2);

    log('initialized');

    const space1 = await client1.spaces.create();
    log('spaces.create', { key: space1.key });
    const [, { invitation: guestInvitation }] = await Promise.all(
      performInvitation({ host: space1, guest: client2.spaces }),
    );
    invariant(guestInvitation);
    const guestSpaceKey = toPublicKey(guestInvitation.spaceKey);
    invariant(guestSpaceKey);
    const space2 = await waitForSpace(client2, guestSpaceKey, {
      ready: true,
    });

    const hello = new Trigger<GossipMessage>();
    await space2.listen('hello', (message) => hello.wake(message)).ready;
    await space1.postMessage('hello', { data: 'Hello, world!' });

    const goodbye = new Trigger<GossipMessage>();
    await space2.listen('goodbye', (message) => goodbye.wake(message)).ready;
    await space1.postMessage('goodbye', { data: 'Goodbye' });

    // Guards against a hang, so it is generous: two peers replicating is not a latency assertion, and
    // both 200ms and 2s were under the round trip's own cost on a loaded runner.
    const [helloMessage, goodbyeMessage] = await asyncTimeout(Promise.all([hello.wait(), goodbye.wait()]), 30_000);
    expect(helloMessage.channelId).to.include('hello');
    expect(unpackJson(helloMessage.payload)).to.deep.contain({ data: 'Hello, world!' });
    expect(goodbyeMessage.channelId).to.include('goodbye');
    expect(unpackJson(goodbyeMessage.payload)).to.deep.contain({ data: 'Goodbye' });
  });

  // Trying to read from the feed, even if the range is not set to be downloaded, will trigger a download.
  test.skip('peer do not load mutations before epoch', async () => {
    const testBuilder = new TestBuilder();

    const services1 = testBuilder.createLocalClientServices();
    const client1 = new Client({ services: services1 });

    const services2 = testBuilder.createLocalClientServices();
    const client2 = new Client({ services: services2 });
    await client1.initialize();
    onTestFinished(() => client1.destroy());
    await client2.initialize();
    onTestFinished(() => client2.destroy());
    await client1.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'Peer 1' }));
    await client2.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'Peer 2' }));
    const space1 = await client1.spaces.create();
    await space1.waitUntilReady();

    const dataSpaceManager1 = await EffectEx.runPromise(
      services1.stack.getServiceBroker().resolve(SpacesContract.ManagerService, {}).pipe(Effect.orDie, Effect.scoped),
    );
    const dataSpace1 = dataSpaceManager1.spaces.get(space1.key);
    const feedKey = dataSpace1!.inner.dataFeedKey;
    const hypercoreStore1 = await EffectEx.runPromise(
      services1.stack.getServiceBroker().resolve(HypercoreStoreService, {}).pipe(Effect.orDie, Effect.scoped),
    );
    const feed1 = hypercoreStore1.getHypercore(feedKey!)!;

    const amount = 10;
    {
      // Create mutations and epoch.
      for (const i of range(amount)) {
        const expando = Obj.make(TestSchema$.Expando, { id: i.toString(), data: i.toString() });
        space1.db.add(expando);
      }
      // Wait to process all mutations.
      await space1.db.flush();
      // Create epoch.
      await client1.services.services.SpacesService?.createEpoch({
        spaceKey: space1.key,
      });
    }

    // log.break();
    // log.info('epoch created', { feedToCheck: feedKey, length: feed1.length })

    await Promise.all(performInvitation({ host: space1, guest: client2.spaces }));

    await waitForSpace(client2, space1.key, { ready: true });
    const hypercoreStore2 = await EffectEx.runPromise(
      services2.stack.getServiceBroker().resolve(HypercoreStoreService, {}).pipe(Effect.orDie, Effect.scoped),
    );
    const feed2 = hypercoreStore2.getHypercore(feedKey!)!;

    // log.info('check instance', { feed: getPrototypeSpecificInstanceId(feed2), coreKey: Buffer.from(feed2.core.key).toString('hex') })

    // Check that second peer does not have mutations before epoch.
    expect(feed1 !== feed2).to.eq(true);
    for (const i of range(feed1.length)) {
      expect(feed2.has(i)).to.be.false;
    }

    {
      // Create more mutations on first peer.
      const expando = Obj.make(TestSchema$.Expando, { id: 'another one', data: 'something' });
      space1.db.add(expando);

      // Wait to process new mutation on second peer.
      // await dataSpace2!.inner.dataPipeline.waitUntilTimeframe(new Timeframe([[feedKey!, amount + 1]]));
      // expect(feed2.has(amount + 1)).to.be.true;
    }
  });

  test('space properties are reactive', async () => {
    const [client] = await createInitializedClients(1, { storage: true });

    const space = await client.spaces.create();
    await space.waitUntilReady();
    const trigger = new Trigger();
    getObjectCore(space.properties).updates.on(() => {
      trigger.wake();
    });

    expect(space.state.get()).to.equal(SpaceState.SPACE_READY);
    Obj.update(space.properties, (obj) => {
      obj.name = 'example';
    });
    await trigger.wait({ timeout: 500 });
    expect(space.properties.name).to.equal('example');
  });

  test('objects are owned by spaces', async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const space = await client.spaces.create();

    const obj = space.db.add(Obj.make(TestSchema$.Expando, { data: 'test' }));
    expect(getSpace(obj)).to.equal(space);
  });

  test('spaces can be opened and closed', async () => {
    const [client] = await createInitializedClients(1);
    await registerTypes(client);

    const space = await client.spaces.create();

    const { id } = space.db.add(Obj.make(TestSchema$.Expando, { data: 'test' }));
    await space.db.flush();

    await space.close();
    // Since updates are throttled we need to wait for the state to change.
    await waitForSpaceState(space, SpaceState.SPACE_INACTIVE, 1000);

    await space.open();
    await space.waitUntilReady();
    await waitForSpaceState(space, SpaceState.SPACE_READY, 1000);
    expect(space.db.getObjectById(id)).to.exist;

    Obj.update(space.db.getObjectById(id)!, (obj) => {
      obj.data = 'test2';
    });
    await space.db.flush();
  });

  test('spaces can be opened and closed with two clients', async () => {
    const testBuilder = new TestBuilder();
    const host = testBuilder.createClientServicesHost();
    await host.open(new Context());

    log.info('host opened');

    const [client1, server1] = testBuilder.createClientServer(host);
    void server1.open();
    await client1.initialize();
    await registerTypes(client1);
    onTestFinished(() => client1.destroy());

    const [client2, server2] = testBuilder.createClientServer(host);
    void server2.open();
    await client2.initialize();
    await registerTypes(client2);
    onTestFinished(() => client2.destroy());

    log.info('ready');

    await client1.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'test-user' }));

    const space1 = await client1.spaces.create();
    const obj = space1.db.add(Obj.make(TestSchema$.Expando, { data: 'test' }));
    await space1.db.flush();

    const space2 = await waitForSpace(client2, space1.key, { ready: true });
    await waitForObject(space2, obj);

    await space1.close();
    // Since updates are throttled we need to wait for the state to change.
    await waitForSpaceState(space2, SpaceState.SPACE_INACTIVE, 1_000);

    await space1.open();
    await waitForSpaceState(space2, SpaceState.SPACE_READY, 1_000);
    expect(space2.db.getObjectById(obj.id)).to.exist;

    Obj.update(space2.db.getObjectById(obj.id)!, (obj) => {
      obj.data = 'test2';
    });
    await space2.db.flush();
  });

  test('two clients sharing services receive reactive notifications for new objects', async () => {
    const testBuilder = new TestBuilder();
    const host = testBuilder.createClientServicesHost();
    await host.open(new Context());
    onTestFinished(() => host.close(Context.default()));

    const [client1, server1] = testBuilder.createClientServer(host);
    void server1.open();
    await client1.initialize();
    await registerTypes(client1);
    onTestFinished(() => client1.destroy());

    const [client2, server2] = testBuilder.createClientServer(host);
    void server2.open();
    await client2.initialize();
    await registerTypes(client2);
    onTestFinished(() => client2.destroy());

    await client1.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'test-user' }));

    // Client 1 creates a space.
    const space1 = await client1.spaces.create();
    await space1.waitUntilReady();

    // Client 2 opens the same space and waits for it to be ready.
    const space2 = await waitForSpace(client2, space1.key, { ready: true });

    // Now both clients have the space open.
    // Client 1 creates an object.
    const obj = space1.db.add(Obj.make(TestSchema$.Expando, { data: 'test-reactive' }));
    await space1.db.flush();

    // Client 2 should see the object via reactive notification.
    // This tests the bug where sibling proxies don't receive change notifications.
    await waitForObject(space2, obj);

    expect(space2.db.getObjectById(obj.id)).to.exist;
    expect((space2.db.getObjectById(obj.id) as any).data).to.equal('test-reactive');
  });

  test('text replicates between clients', async () => {
    const [host, guest] = await createInitializedClients(2);
    [host, guest].forEach(registerTypes);

    const [hostSpace, guestSpace] = await createSharedSpace(host, guest);

    const hostDocument = hostSpace.db.add(createDocument());
    await hostSpace.db.flush();
    await waitForObject(guestSpace, hostDocument);

    const text = Obj.make(TestSchema.TextV0Type, { content: 'Hello, world!' });
    Obj.update(hostDocument, (hostDocument) => {
      hostDocument.content = Ref.make(text);
    });

    await expect.poll(() => getDocumentText(guestSpace, hostDocument.id)).toEqual('Hello, world!');
  });

  test('collection-sync replicates missing documents', async () => {
    const [host, guest] = await createInitializedClients(2, { storage: true });
    [host, guest].forEach(registerTypes);

    const hostSpace = await host.spaces.create();
    const hostDocument = hostSpace.db.add(createDocument());
    Obj.update(hostDocument.content as any, (c: any) => {
      c.content = 'Hello, world!';
    });
    await hostSpace.db.flush();

    await host.destroy();
    await host.initialize();
    const reloadedSpace = host.spaces.get().find((s) => s.id === hostSpace.id)!;
    await reloadedSpace.waitUntilReady();

    const [_, guestSpace] = await inviteMember(reloadedSpace, guest);
    await waitForObject(guestSpace, hostDocument);

    await expect.poll(() => getDocumentText(guestSpace, hostDocument.id)).toEqual('Hello, world!');
  });

  test('peer gains access to new documents', async () => {
    const [host, guest] = await createInitializedClients(2);
    [host, guest].forEach(registerTypes);

    // Create a shared space to have an active connection.
    await createSharedSpace(host, guest);

    // Create a document in a space to which guest doesn't yet have access.
    const hostSpace2 = await host.spaces.create();
    const hostDocument = hostSpace2.db.add(createDocument());
    await hostSpace2.db.flush();

    // Grant the access.
    await Promise.all(performInvitation({ host: hostSpace2, guest: guest.spaces }));
    const guestSpace = await waitForSpace(guest, hostSpace2.key, {
      ready: true,
    });

    await waitForObject(guestSpace, hostDocument);
  });

  test('peers do not gain access to documents from another space', async () => {
    const [alice, bob] = await createInitializedClients(3);
    [alice, bob].forEach(registerTypes);

    const bobPersonalSpace = await bob.spaces.create();
    const bobPersonalDoc = bobPersonalSpace.db.add(createDocument());

    const [aliceSharedSpace, bobSharedSpace] = await createSharedSpace(alice, bob);
    const sharedDoc = bobSharedSpace.db.add(createDocument());

    await waitForObject(aliceSharedSpace, sharedDoc);

    // Anchor on a positive signal instead of a fixed delay: a marker created after
    // `bobPersonalDoc` that DOES replicate bounds the window in which any (incorrect)
    // replication of `bobPersonalDoc` would also have arrived.
    const marker = bobSharedSpace.db.add(createDocument());
    await waitForObject(aliceSharedSpace, marker);

    expect(aliceSharedSpace.db.getObjectById(bobPersonalDoc.id)).toBeUndefined();
  });

  test('peers do not gain transitive access to documents from another space', async () => {
    const [alice, bob, eve] = await createInitializedClients(3);
    [alice, bob, eve].forEach(registerTypes);

    // Eve should not gain transitive access to the document created by bob in space A
    const [aliceSpaceA, bobSpaceA] = await createSharedSpace(alice, bob);
    const doc1 = bobSpaceA.db.add(createDocument());
    const [bobSpaceB, eveSpaceB] = await createSharedSpace(bob, eve);

    // Create a document in a space to which Eve shouldn't have access.
    const doc2 = bobSpaceA.db.add(createDocument());

    await Promise.all([doc1, doc2].map((doc) => waitForObject(aliceSpaceA, doc)));

    // Anchor on a positive signal instead of a fixed delay: a marker created in the
    // bob/eve shared space after doc1/doc2 bounds the window in which any (incorrect)
    // transitive replication of doc1/doc2 into eveSpaceB would also have arrived.
    const marker = bobSpaceB.db.add(createDocument());
    await waitForObject(eveSpaceB, marker);

    [doc1, doc2].forEach((doc) => expect(eveSpaceB.db.getObjectById(doc.id)).toBeUndefined());
  });

  test('share two spaces between clients', async () => {
    const [host, guest] = await createInitializedClients(2);
    [host, guest].forEach(registerTypes);

    {
      const [hostSpace, guestSpace] = await createSharedSpace(host, guest);

      const hostDocument = hostSpace.db.add(createDocument());
      await hostSpace.db.flush();
      await waitForObject(guestSpace, hostDocument);

      const text = Obj.make(TestSchema.TextV0Type, {
        content: 'Hello, world!',
      });
      Obj.update(hostDocument, (hostDocument) => {
        hostDocument.content = Ref.make(text);
      });

      await expect.poll(() => getDocumentText(guestSpace, hostDocument.id)).toEqual('Hello, world!');
    }

    {
      const [hostSpace, guestSpace] = await createSharedSpace(host, guest);

      const hostDocument = hostSpace.db.add(createDocument());
      await hostSpace.db.flush();
      await waitForObject(guestSpace, hostDocument);

      const text = Obj.make(TestSchema.TextV0Type, {
        content: 'Hello, world!',
      });
      Obj.update(hostDocument, (hostDocument) => {
        hostDocument.content = Ref.make(text);
      });

      await expect.poll(() => getDocumentText(guestSpace, hostDocument.id)).toEqual('Hello, world!');
    }
  });

  test('queries respect space boundaries', async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const spaceA = await client.spaces.create();
    const spaceB = await client.spaces.create();

    const objA = spaceA.db.add(Obj.make(TestSchema$.Expando, { data: 'object A' }));
    const objB = spaceB.db.add(Obj.make(TestSchema$.Expando, { data: 'object B' }));

    await spaceA.db.flush();
    await spaceB.db.flush();

    const [wait, inc] = latch({ count: 2, timeout: 1000 });

    const getTypename = (obj: any) => {
      const typeRef = getObjectCore(obj).getType();
      if (!typeRef) {
        return undefined;
      }
      const uri = EncodedReference.toURI(typeRef);
      const parsed = DXN.tryMake(uri);
      return parsed ? DXN.getName(parsed) : undefined;
    };

    spaceA.db.query(Filter.everything()).subscribe(
      (query) => {
        const objects = query.results;
        expect(objects).to.have.length(2);
        expect(objects.some((obj) => getTypename(obj) === Type.getTypename(SpaceProperties))).to.be.true;
        expect(objects.some((obj) => obj === objA)).to.be.true;
        inc();
      },
      { fire: true },
    );

    spaceB.db.query(Filter.everything()).subscribe(
      (query) => {
        const objects = query.results;
        expect(objects).to.have.length(2);
        expect(objects.some((obj) => getTypename(obj) === Type.getTypename(SpaceProperties))).to.be.true;
        expect(objects.some((obj) => obj === objB)).to.be.true;
        inc();
      },
      { fire: true },
    );

    await wait();
  });

  test('object receives updates from another peer', async () => {
    const [host, guest] = await createInitializedClients(2);
    await Promise.all([host, guest].map(registerTypes));

    const hostSpace = await host.spaces.create();
    await hostSpace.waitUntilReady();
    const hostRoot = hostSpace.db.add(
      Obj.make(TestSchema$.Expando, { entries: [Ref.make(Obj.make(TestSchema$.Expando, { name: 'first' }))] }),
    );

    await Promise.all(performInvitation({ host: hostSpace, guest: guest.spaces }));
    const guestSpace = await waitForSpace(guest, hostSpace.key, {
      ready: true,
    });

    {
      const done = new Trigger();
      await waitForObject(guestSpace, hostRoot);
      const guestRoot = guestSpace.db.getObjectById(hostRoot.id)!;
      expect(guestRoot).toBeDefined();

      const unsub = getObjectCore(guestRoot).updates.on(() => {
        if (guestRoot.entries.length === 2) {
          done.wake();
        }
      });

      onTestFinished(() => unsub());

      Obj.update(hostRoot, (hostRoot) => {
        hostRoot.entries.push(Ref.make(Obj.make(TestSchema$.Expando, { name: 'second' })));
      });
      await done.wait({ timeout: 1_000 });
    }
  });

  test('getEpochs', async () => {
    const [client] = await createInitializedClients(1, { storage: true });

    const space = await client.spaces.create();
    await space.internal.createEpoch({
      migration: SpacesService.Migration.enums.PRUNE_AUTOMERGE_ROOT_HISTORY,
    });
    const epochs = await space.internal.getEpochs();
    expect(epochs.length).to.eq(2);
  });

  test('export space archive', { timeout: 3_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const space = await client.spaces.create();
    space.db.add(createDocument());
    await space.db.flush();
    const archive = await space.internal.export();
    expect(archive.contents.length).to.be.greaterThan(0);
  });

  test('export space archive with feeds', { timeout: 5_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const space = await client.spaces.create();
    space.db.add(createDocument());
    await space.db.flush();

    const feedObj = space.db.add(Feed.make({}));
    await space.db.flush();
    await space.db.appendToFeed(feedObj, [
      Obj.make(TestSchema$.Expando, { name: 'queue-item-1' }),
      Obj.make(TestSchema$.Expando, { name: 'queue-item-2' }),
    ]);

    const archive = await space.internal.export();
    expect(archive.contents.length).to.be.greaterThan(0);

    const { Spaces } = await import('@dxos/client-services');
    const extracted = await Spaces.extractSpaceArchive(archive);
    expect(Object.keys(extracted.feeds).length).to.be.greaterThan(0);

    const feedIds = Object.keys(extracted.feeds);
    const feed = extracted.feeds[feedIds[0]];
    expect(feed.metadata.namespace).toBe('data');
    expect(feed.blocks.length).toBe(2);
  });

  test('import space archive keeps feed messages', { timeout: 10_000 }, async ({ expect }) => {
    const [client1, client2] = await createInitializedClients(2, { storage: true });
    await Promise.all([client1, client2].map(registerTypes));

    const space = await client1.spaces.create();
    const feedObj = space.db.add(Feed.make({}));
    await space.db.flush();
    await space.db.appendToFeed(feedObj, [
      Obj.make(TestSchema$.Expando, { name: 'queue-item-1' }),
      Obj.make(TestSchema$.Expando, { name: 'queue-item-2' }),
    ]);
    const archive = await space.internal.export();

    const importedSpace = await client2.spaces.import(archive);
    const importedFeed = await importedSpace.db.query(Filter.id(feedObj.id)).first();
    const feedUri = Feed.getFeedUri(importedFeed);
    invariant(feedUri, 'feed URI missing');
    await expect
      .poll(async () =>
        (await importedSpace.db.query(Query.select(Filter.everything()).from(Scope.feed(feedUri))).run())
          .map((item) => item.name)
          .sort(),
      )
      .toEqual(['queue-item-1', 'queue-item-2']);
  });

  test('import space archive', { timeout: 3_000, retry: 1 }, async () => {
    const [client1, client2] = await createInitializedClients(2, {
      storage: true,
    });
    [client1, client2].forEach(registerTypes);

    const space = await client1.spaces.create();
    const doc1 = space.db.add(createDocument());
    await space.db.flush();
    const archive = await space.internal.export();
    expect(archive.contents.length).to.be.greaterThan(0);

    const importedSpace = await client2.spaces.import(archive);
    expect(importedSpace.id).not.toEqual(space.id);
    expect((await importedSpace.db.query(Filter.id(doc1.id)).first()).title).toEqual(doc1.title);
  });

  test('imported space archive is queryable by type', { timeout: 5_000 }, async ({ expect }) => {
    const [client1, client2] = await createInitializedClients(2, {
      storage: true,
    });
    await Promise.all([client1, client2].map(registerTypes));

    const space = await client1.spaces.create();
    const doc1 = space.db.add(createDocument());
    await space.db.flush();
    const archive = await space.internal.export();

    const importedSpace = await client2.spaces.import(archive);
    await expect
      .poll(async () => (await importedSpace.db.query(Filter.type(TestSchema.DocumentType)).run()).map((doc) => doc.id))
      .toEqual([doc1.id]);
  });

  test('export space archive (JSON)', { timeout: 3_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const space = await client.spaces.create();
    space.db.add(createDocument());
    await space.db.flush();
    const archive = await space.internal.export({ format: SpacesService.SpaceArchiveFormat.enums.JSON });
    expect(archive.contents.length).to.be.greaterThan(0);
    expect(archive.format).toBe(SpacesService.SpaceArchiveFormat.enums.JSON);
    expect(archive.filename.endsWith('.dx.json')).toBe(true);

    // JSON must be parseable.
    const parsed = JSON.parse(new TextDecoder().decode(archive.contents));
    expect(parsed).toHaveProperty('objects');
    expect(Array.isArray(parsed.objects)).toBe(true);
  });

  test('export space archive with feeds (JSON)', { timeout: 5_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const space = await client.spaces.create();
    space.db.add(createDocument());

    const feedObj = space.db.add(Obj.make(Feed.Feed, { name: 'test-feed' }));
    await space.db.flush();
    const feedDXN = Feed.getFeedUri(feedObj);
    expect(feedDXN).toBeDefined();
    await space.db.appendToFeed(feedObj, [
      Obj.make(TestSchema$.Expando, { name: 'queue-item-1' }),
      Obj.make(TestSchema$.Expando, { name: 'queue-item-2' }),
    ]);

    const archive = await space.internal.export({ format: SpacesService.SpaceArchiveFormat.enums.JSON });
    const parsed = JSON.parse(new TextDecoder().decode(archive.contents));
    expect(parsed.feeds).toBeDefined();
    expect(parsed.feeds.length).toBeGreaterThan(0);
    const feedEntry = parsed.feeds.find((f: any) => f.feedObjectId === feedObj.id);
    expect(feedEntry).toBeDefined();
    expect(feedEntry.messages.length).toBe(2);
  });

  test('import space archive (JSON)', { timeout: 5_000, retry: 1 }, async () => {
    const [client1, client2] = await createInitializedClients(2, { storage: true });
    [client1, client2].forEach(registerTypes);

    const space = await client1.spaces.create();
    const doc1 = space.db.add(createDocument());
    await space.db.flush();
    const archive = await space.internal.export({ format: SpacesService.SpaceArchiveFormat.enums.JSON });
    expect(archive.contents.length).to.be.greaterThan(0);

    const importedSpace = await client2.spaces.import(archive);
    expect(importedSpace.id).not.toEqual(space.id);
    expect((await importedSpace.db.query(Filter.id(doc1.id)).first()).title).toEqual(doc1.title);
  });

  test('import space archive (JSON) with feed messages', { timeout: 5_000, retry: 1 }, async () => {
    const [client1, client2] = await createInitializedClients(2, { storage: true });
    [client1, client2].forEach(registerTypes);

    // Create a feed with a couple of objects on client 1.
    const space = await client1.spaces.create();
    const feedObj = space.db.add(Feed.make({ name: 'test-feed' }));
    await space.db.flush();
    const feedDXN = Feed.getFeedUri(feedObj);
    expect(feedDXN).toBeDefined();
    await space.db.appendToFeed(feedObj, [
      Obj.make(TestSchema$.Expando, { name: 'msg-1' }),
      Obj.make(TestSchema$.Expando, { name: 'msg-2' }),
    ]);

    // Export as JSON, import on client 2.
    const archive = await space.internal.export({ format: SpacesService.SpaceArchiveFormat.enums.JSON });
    expect(archive.contents.length).to.be.greaterThan(0);
    const importedSpace = await client2.spaces.import(archive);
    expect(importedSpace.id).not.toEqual(space.id);

    // Query the Feed object on client 2.
    const importedFeed = await importedSpace.db.query(Filter.type(Feed.Feed)).first();
    expect(importedFeed.name).toEqual('test-feed');

    // Query the messages from within the feed on client 2.
    const messages = await importedSpace.db.query(Query.type(TestSchema$.Expando).from(importedFeed)).run();
    expect(messages.length).toEqual(2);
    expect(messages.map((m: any) => m.name).sort()).toEqual(['msg-1', 'msg-2']);
  });

  test('a feed exported alone merges into an existing space, once', { timeout: 10_000 }, async () => {
    const [client1, client2] = await createInitializedClients(2, { storage: true });
    [client1, client2].forEach(registerTypes);

    const source = await client1.spaces.create();
    const document = source.db.add(createDocument());
    const facts = source.db.add(Feed.make({ name: 'facts' }));
    const other = source.db.add(Feed.make({ name: 'other' }));
    await source.db.flush();
    await source.db.appendToFeed(facts, [
      Obj.make(TestSchema$.Expando, { name: 'fact-1' }),
      Obj.make(TestSchema$.Expando, { name: 'fact-2' }),
    ]);
    await source.db.appendToFeed(other, [Obj.make(TestSchema$.Expando, { name: 'not-exported' })]);

    // A listed id that names no feed does not pull its object in.
    const archive = await source.internal.export({ feedIds: [facts.id, document.id] });
    expect(archive.format).toBe(SpacesService.SpaceArchiveFormat.enums.JSON);
    const parsed = JSON.parse(new TextDecoder().decode(archive.contents));
    expect(parsed.objects.map((obj: { id: string }) => obj.id)).toEqual([facts.id]);

    const target = await client2.spaces.create();
    const imported = await client2.spaces.import(archive, { into: target.id });
    expect(imported.id).toEqual(target.id);
    // Importing the same archive again adds nothing.
    await client2.spaces.import(archive, { into: target.id });

    // The import writes on the host; the client sees it once the space's documents replicate.
    await expect
      .poll(async () => (await target.db.query(Filter.type(Feed.Feed)).run()).map((feed) => feed.name))
      .toEqual(['facts']);
    const feeds = await target.db.query(Filter.type(Feed.Feed)).run();
    await expect
      .poll(async () =>
        (await target.db.query(Query.type(TestSchema$.Expando).from(feeds[0])).run())
          .map((item: any) => item.name)
          .sort(),
      )
      .toEqual(['fact-1', 'fact-2']);
  });

  test('merging a feed into the space that already holds it adds no duplicate', { timeout: 10_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    const space = await client.spaces.create();
    const facts = space.db.add(Feed.make({ name: 'facts' }));
    await space.db.flush();
    await space.db.appendToFeed(facts, [Obj.make(TestSchema$.Expando, { name: 'fact-1' })]);

    const archive = await space.internal.export({ feedIds: [facts.id] });
    await client.spaces.import(archive, { into: space.id });
    await space.db.flush();

    // The space's own export lists every object structure it stores, so a second copy of the feed would show twice.
    const stored = await space.internal.export({ format: SpacesService.SpaceArchiveFormat.enums.JSON });
    const { objects } = JSON.parse(new TextDecoder().decode(stored.contents));
    expect(objects.filter((obj: { id: string }) => obj.id === facts.id)).toHaveLength(1);
    const items = await space.db.query(Query.type(TestSchema$.Expando).from(facts)).run();
    expect(items.map((item: any) => item.name)).toEqual(['fact-1']);
  });

  test('import archive applies tags to the new space', { timeout: 5_000, retry: 1 }, async () => {
    const [client1, client2] = await createInitializedClients(2, { storage: true });
    [client1, client2].forEach(registerTypes);

    const space = await client1.spaces.create();
    space.db.add(createDocument());
    await space.db.flush();
    const archive = await space.internal.export({ format: SpacesService.SpaceArchiveFormat.enums.JSON });

    const importedSpace = await client2.spaces.import(archive, { tags: ['org.dxos.test.exemplar'] });
    expect(importedSpace.tags).toContain('org.dxos.test.exemplar');
  });

  test('import JSON into existing space', { timeout: 5_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    // Create source space with objects.
    const sourceSpace = await client.spaces.create({ name: 'Source' });
    await sourceSpace.waitUntilReady();
    const obj = sourceSpace.db.add(Obj.make(TestSchema$.Expando, { name: 'test-object' }));
    await sourceSpace.db.flush();

    // Export source space.
    const serializer = new Serializer();
    const exported = await serializer.export(sourceSpace.internal.db);

    // Create target space with its own properties.
    const targetSpace = await client.spaces.create({ name: 'Target' });
    await targetSpace.waitUntilReady();

    // Import into existing space, skipping SpaceProperties.
    await importSpace(targetSpace.internal.db, exported, { ignoreTypes: [Type.getTypename(SpaceProperties)] });

    // Verify objects imported.
    const importedObj = await targetSpace.internal.db.query(Filter.id(obj.id)).first();
    expect(importedObj).toBeDefined();
    expect(importedObj.name).toEqual('test-object');

    // Verify target SpaceProperties unchanged.
    expect(targetSpace.properties.name).toEqual('Target');
  });

  test('import JSON with feed data into existing space', { timeout: 10_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    // Create source space with Feed + queue messages.
    const sourceSpace = await client.spaces.create({ name: 'Source' });
    await sourceSpace.waitUntilReady();
    const obj = sourceSpace.db.add(Obj.make(TestSchema$.Expando, { name: 'doc-in-source' }));
    const feedObj = sourceSpace.db.add(Feed.make({ name: 'test-feed', namespace: 'data' }));
    await sourceSpace.db.flush();

    const feedURI = Feed.getFeedUri(feedObj);
    expect(feedURI).toBeDefined();
    await sourceSpace.db.appendToFeed(feedObj, [
      Obj.make(TestSchema$.Expando, { name: 'msg-1' }),
      Obj.make(TestSchema$.Expando, { name: 'msg-2' }),
    ]);

    // Export: ECHO objects + feed data.
    const serializer = new Serializer();
    const exported = await serializer.export(sourceSpace.internal.db);

    // Read feed messages for export.
    const queueMessages = await sourceSpace.db
      .query(Query.select(Filter.everything()).from(Scope.feed(feedURI!)))
      .run();
    exported.feeds = [
      {
        feedObjectId: feedObj.id,
        namespace: feedObj.namespace ?? 'data',
        messages: queueMessages.map((msg) => Obj.toJSON(msg as Obj.Any)),
      },
    ];

    // Create target space.
    const targetSpace = await client.spaces.create({ name: 'Target' });
    await targetSpace.waitUntilReady();

    // Import ECHO objects.
    await importSpace(targetSpace.internal.db, exported, { ignoreTypes: [Type.getTypename(SpaceProperties)] });

    // Verify ECHO objects imported.
    const importedObj = await targetSpace.internal.db.query(Filter.id(obj.id)).first();
    expect(importedObj).toBeDefined();
    expect(importedObj.name).toEqual('doc-in-source');

    // Verify Feed object imported.
    const importedFeed = await targetSpace.internal.db
      .query(Filter.and(Filter.type(Feed.Feed), Filter.id(feedObj.id)))
      .first();
    expect(importedFeed).toBeDefined();

    // Import feed messages.
    const targetFeedURI = Feed.getFeedUri(importedFeed);
    expect(targetFeedURI).toBeDefined();

    const refResolver = targetSpace.internal.db.graph.createRefResolver({
      context: { space: targetSpace.internal.db.spaceId },
    });
    const hydratedMessages = await Promise.all(
      exported.feeds![0].messages.map((msg) => Obj.fromJSON(msg, { refResolver })),
    );
    await targetSpace.db.appendToFeed(importedFeed, hydratedMessages);

    // Verify feed messages restored.
    const restoredMessages = await targetSpace.db
      .query(Query.select(Filter.everything()).from(Scope.feed(targetFeedURI!)))
      .run();
    expect(restoredMessages.length).toEqual(2);

    // Verify target SpaceProperties unchanged.
    expect(targetSpace.properties.name).toEqual('Target');
  });

  test('import JSON without feeds field (backward compat)', { timeout: 5_000 }, async () => {
    const [client] = await createInitializedClients(1, { storage: true });
    await registerTypes(client);

    // Create source space.
    const sourceSpace = await client.spaces.create({ name: 'Source' });
    await sourceSpace.waitUntilReady();
    const obj = sourceSpace.db.add(Obj.make(TestSchema$.Expando, { name: 'old-format-obj' }));
    await sourceSpace.db.flush();

    // Export without feeds (old format).
    const serializer = new Serializer();
    const exported = await serializer.export(sourceSpace.internal.db);
    // Ensure no feeds field.
    delete exported.feeds;

    // Import into existing space.
    const targetSpace = await client.spaces.create({ name: 'Target' });
    await targetSpace.waitUntilReady();
    await importSpace(targetSpace.internal.db, exported, { ignoreTypes: [Type.getTypename(SpaceProperties)] });

    // Verify objects imported without errors.
    const importedObj = await targetSpace.internal.db.query(Filter.id(obj.id)).first();
    expect(importedObj).toBeDefined();
    expect(importedObj.name).toEqual('old-format-obj');
  });

  test('creates a space with locked membership policy', async () => {
    const [client] = await createInitializedClients(1, { storage: true });

    const space = await client.spaces.create({}, { membershipPolicy: MembershipPolicy.LOCKED });
    expect(space.membershipPolicy).toEqual(MembershipPolicy.LOCKED);
    expect(space.members.get()).to.have.length(1);
  });

  test('space membership policy defaults to INVITE', async () => {
    const [client] = await createInitializedClients(1, { storage: true });

    const space = await client.spaces.create();
    expect(space.membershipPolicy).toEqual(MembershipPolicy.INVITE);
  });

  const createInitializedClients = async (
    count: number,
    options?: CreateInitializedClientsOptions,
  ): Promise<Client[]> => {
    const context = new Context();
    onTestFinished(async () => {
      await context.dispose();
    });

    return createInitializedClientsWithContext(context, count, options);
  };

  const createSharedSpace = async (host: Client, guest: Client) => {
    return inviteMember(await host.spaces.create(), guest);
  };

  const inviteMember = async (hostSpace: Space, guest: Client) => {
    await Promise.all(performInvitation({ host: hostSpace, guest: guest.spaces }));
    const guestSpace = await waitForSpace(guest, hostSpace.key, {
      ready: true,
    });
    return [hostSpace, guestSpace];
  };

  const getDocumentText = (space: Space, documentId: string): string => {
    return space.db.getObjectById<TestSchema.DocumentType>(documentId)!.content.target!.content;
  };

  const registerTypes = async (client: Client) => {
    await client.addTypes([TestSchema$.Expando, TestSchema.DocumentType, TestSchema.TextV0Type, Feed.Feed]);
  };

  const createDocument = (): TestSchema.DocumentType => {
    const text = Obj.make(TestSchema.TextV0Type, { content: 'Hello, world!' });
    return Obj.make(TestSchema.DocumentType, {
      title: 'Test document',
      content: Ref.make(text),
    });
  };

  const waitForObject = async (space: Space, object: Obj.Unknown) => {
    await expect.poll(() => space.db.getObjectById(object.id)).not.toEqual(undefined);
  };

  const waitForSpaceState = async (space: Space, state: SpaceState, timeout: number) => {
    await expect.poll(() => space.state.get(), { timeout }).toEqual(state);
  };
});
