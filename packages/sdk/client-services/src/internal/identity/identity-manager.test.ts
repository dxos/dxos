//
// Copyright 2022 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { describe, expect, onTestFinished, test } from 'vitest';

import { Trigger, waitForCondition } from '@dxos/async';
import { Context } from '@dxos/context';
import { credentialPayload, getCredentialAssertion } from '@dxos/credentials';
import { SPACE_ROOT_TYPE, type SpaceRoot, createIdFromSpaceKey, isSpaceRoot } from '@dxos/echo-protocol';
import { HypercoreFactory, HypercoreStore } from '@dxos/feed-store';
import { invariant } from '@dxos/invariant';
import { Keyring } from '@dxos/keyring';
import { MemorySignalManager, MemorySignalManagerContext } from '@dxos/messaging';
import { MemoryTransportFactory, SwarmNetworkManager } from '@dxos/network-manager';
import { fromPublicKey, requirePublicKey } from '@dxos/protocols/buf';
import type { FeedMessage } from '@dxos/protocols/buf/dxos/echo/feed_pb';
import { PeerSchema } from '@dxos/protocols/buf/dxos/edge/messenger_pb';
import {
  AuthorizedDeviceSchema,
  DeviceType,
  ProfileDocumentSchema,
} from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { type Storage, StorageType, createStorage } from '@dxos/random-access-storage';

import { openCredentialsDocument } from '../../CredentialsDocument.ts';
import { MetadataStore } from '../metadata/index.ts';
import { valueEncoding } from '../pipeline/index.ts';
import { AuthStatus, SpaceManager } from '../space/index.ts';
import { createServiceContext } from '../testing/index.ts';
import { IdentityManager } from './identity-manager.ts';

describe('identity/identity-manager', () => {
  const setupPeer = async ({
    signalContext = new MemorySignalManagerContext(),
    storage = createStorage({ type: StorageType.RAM }),
  }: {
    signalContext?: MemorySignalManagerContext;
    storage?: Storage;
  } = {}) => {
    const metadataStore = new MetadataStore(storage.createDirectory('metadata'));

    const keyring = new Keyring(storage.createDirectory('keyring'));
    const hypercoreStore = new HypercoreStore<FeedMessage>({
      factory: new HypercoreFactory<FeedMessage>({
        root: storage.createDirectory('feeds'),
        signer: keyring,
        hypercore: {
          valueEncoding,
        },
      }),
    });

    onTestFinished(() => hypercoreStore.close());

    const networkManager = new SwarmNetworkManager({
      signalManager: new MemorySignalManager(signalContext),
      transportFactory: MemoryTransportFactory,
    });
    const spaceManager = new SpaceManager({
      hypercoreStore,
      networkManager,
      metadataStore,
    });
    // The automerge scheme is opt-in in the product; these tests are what cover it.
    const identityManager = new IdentityManager({
      metadataStore,
      keyring,
      hypercoreStore,
      spaceManager,
      automergeCredentials: true,
    });

    return {
      networkManager,
      metadataStore,
      identityManager,
      hypercoreStore,
      keyring,
    };
  };

  test('creates identity', async () => {
    const { identityManager } = await setupPeer();
    await identityManager.open(new Context());
    onTestFinished(() => identityManager.close(Context.default()));

    const identity = await identityManager.createIdentity();
    expect(identity).to.exist;
  });

  test('lists a device of a native app as the app, whichever realm its services run in', async () => {
    const peer = await createServiceContext({ runtimeProps: { isNativeApp: true } });
    await peer.open(new Context());
    onTestFinished(() => peer.close());

    const identity = await peer.createIdentity();
    const [device] = identity.authorizedDeviceKeys.values();
    expect(device.type).toBe(DeviceType.NATIVE);
    expect(device.platform).toBe('App');
  });

  test('anchors the halo space on a space root document and mirrors its credentials', async () => {
    const peer = await createServiceContext({ runtimeProps: { automergeCredentials: true } });
    await peer.open(new Context());
    onTestFinished(() => peer.close());

    await peer.createIdentity();
    const identity = peer.identityManager.identity!;
    const spaceId = identity.haloSpaceId;

    // HALO has never had a directory of its own, so anchoring has to mint one for the root to point at.
    const refs = peer.echoHost.getSpaceRootRefs(spaceId);
    expect(refs?.spaceRootDocUrl).to.exist;

    // The id stays key-derived: recovery reconstructs the halo space from `haloSpaceKey` alone, so a
    // root-derived id would leave a recovering device computing an id no document belongs to.
    expect(spaceId).to.equal(await createIdFromSpaceKey(identity.haloSpaceKey));

    const root = await peer.echoHost.loadDoc<SpaceRoot>(new Context(), refs!.spaceRootDocUrl);
    expect(isSpaceRoot(root?.doc())).to.be.true;
    expect(root!.doc()!.spaceId).to.equal(spaceId);

    // Every credential the control feed carries is mirrored into the credentials document.
    const store = await openCredentialsDocument(new Context(), peer.echoHost, spaceId);
    await waitForCondition({ condition: () => store.read().length >= identity.space.spaceState.credentials.length });

    const mirrored = new Set(store.read().map((entry) => entry.id));
    for (const credential of identity.space.spaceState.credentials) {
      expect(mirrored.has(requirePublicKey(credential.id).toHex())).to.be.true;
    }

    // The genesis credential is what makes the chain processable on its own.
    const types = store.read().map((entry) => getCredentialAssertion(entry.credential).$typeName);
    expect(types).to.include('dxos.halo.credentials.SpaceGenesis');
    expect(types).to.include('dxos.halo.credentials.AuthorizedDevice');
  });

  describe('HALO migration executed by edge', () => {
    /**
     * An identity without the flag, plus a HALO root built locally the way edge would mint it, and a
     * stand-in for edge that reports it. `pending` is how many migrate calls edge answers "not yet".
     */
    const setupHaloWithEdgeRoot = async () => {
      const peer = await createServiceContext();
      await peer.open(new Context());
      onTestFinished(() => peer.close());
      await peer.createIdentity();
      const identity = peer.identityManager.identity;
      invariant(identity, 'Identity not initialized.');
      expect(peer.echoHost.getSpaceRootRefs(identity.haloSpaceId)).to.be.undefined;

      const directory = await peer.echoHost.createSpaceRoot(new Context(), identity.haloSpaceKey);
      const rootHandle = await peer.echoHost.automergeHost.createDoc<SpaceRoot>({
        type: SPACE_ROOT_TYPE,
        spaceId: identity.haloSpaceId,
        directory: directory.url,
      });
      await peer.echoHost.automergeHost.flush(new Context(), { documentIds: [rootHandle.documentId] });

      const edge = { root: null as string | null, migrations: 0, pending: 0 };
      const edgeHttpClient = {
        getSpaceRoot: async () => ({ rootDocumentUrl: edge.root }),
        migrateSpaceRoot: async () => {
          edge.migrations++;
          if (edge.root === null || edge.pending > 0) {
            edge.pending--;
            throw new Error('HALO root not available yet');
          }
          return { rootDocumentUrl: edge.root };
        },
      };
      return { peer, identity, edge, edgeHttpClient, rootUrl: rootHandle.url };
    };

    test('a HALO adopts the root edge holds, with the flag off', async () => {
      const { peer, identity, edge, edgeHttpClient, rootUrl } = await setupHaloWithEdgeRoot();
      edge.root = rootUrl;

      await peer.identityManager.setEdgeServices({ edgeHttpClient });

      expect(peer.echoHost.getSpaceRootRefs(identity.haloSpaceId)?.spaceRootDocUrl).to.equal(rootUrl);
      expect(identity.haloSpaceRootUrl).to.equal(rootUrl);
      expect(edge.migrations).to.equal(0);

      // Adopting mirrors the chain into the credentials document, as anchoring does.
      const store = await openCredentialsDocument(new Context(), peer.echoHost, identity.haloSpaceId);
      await waitForCondition({ condition: () => store.read().length >= identity.space.spaceState.credentials.length });
    });

    test('a HALO adopts the root edge holds once a failed lookup is retried', async () => {
      const { peer, identity, edge, edgeHttpClient, rootUrl } = await setupHaloWithEdgeRoot();
      edge.root = rootUrl;
      let lookups = 0;
      const flakyEdge = {
        ...edgeHttpClient,
        getSpaceRoot: async () => {
          if (lookups++ === 0) {
            throw new Error('edge unreachable');
          }
          return edgeHttpClient.getSpaceRoot();
        },
      };

      await peer.identityManager.setEdgeServices({ edgeHttpClient: flakyEdge });
      expect(peer.echoHost.getSpaceRootRefs(identity.haloSpaceId)).to.be.undefined;
      const announced = new Trigger();
      peer.identityManager.stateUpdate.on(() => {
        if (identity.haloSpaceRootUrl === rootUrl) {
          announced.wake();
        }
      });

      // Nothing else triggers anchoring again this session, so only the scheduled retry can adopt the root.
      await waitForCondition({
        condition: () => peer.echoHost.getSpaceRootRefs(identity.haloSpaceId)?.spaceRootDocUrl === rootUrl,
        timeout: 5_000,
      });
      expect(identity.haloSpaceRootUrl).to.equal(rootUrl);
      expect(edge.migrations).to.equal(0);
      // Clients see the root only once the manager announces it.
      await announced.wait({ timeout: 1_000 });
    });

    test('with the flag on, a HALO mints no root of its own while edge cannot be asked', async () => {
      const peer = await createServiceContext({ runtimeProps: { automergeCredentials: true } });
      await peer.open(new Context());
      onTestFinished(() => peer.close());
      const edgeHttpClient = {
        getSpaceRoot: async (): Promise<{ rootDocumentUrl: string | null }> => {
          throw new Error('edge unreachable');
        },
        migrateSpaceRoot: async (): Promise<{ rootDocumentUrl: string }> => {
          throw new Error('edge unreachable');
        },
      };
      await peer.identityManager.setEdgeServices({ edgeHttpClient });

      await peer.createIdentity();
      const identity = peer.identityManager.identity;
      invariant(identity, 'Identity not initialized.');
      // EDGE may already hold a root this device could not see, so minting one here could fork the HALO.
      expect(peer.echoHost.getSpaceRootRefs(identity.haloSpaceId)).to.be.undefined;
    });

    test('migrating on edge retries until edge can anchor, then adopts its root', async () => {
      const { peer, identity, edge, edgeHttpClient, rootUrl } = await setupHaloWithEdgeRoot();
      await peer.identityManager.setEdgeServices({ edgeHttpClient });
      edge.root = rootUrl;
      edge.pending = 2;

      const haloSpaceRootUrl = await peer.identityManager.migrateHaloRootOnEdge(new Context());
      expect(haloSpaceRootUrl).to.equal(rootUrl);
      expect(identity.haloSpaceRootUrl).to.equal(rootUrl);
      expect(edge.migrations).to.equal(3);

      // Idempotent: asking again returns the same root and does not re-adopt.
      expect(await peer.identityManager.migrateHaloRootOnEdge(new Context())).to.equal(rootUrl);
    });
  });

  test('reload from storage', async () => {
    const storage = createStorage({ type: StorageType.RAM });

    const peer1 = await setupPeer({ storage });
    await peer1.metadataStore.load();
    await peer1.identityManager.open(new Context());
    const identity1 = await peer1.identityManager.createIdentity();
    await peer1.identityManager.close(Context.default());
    await peer1.hypercoreStore.close();
    await peer1.metadataStore.close();

    const peer2 = await setupPeer({ storage });
    await peer2.metadataStore.load();
    await peer2.identityManager.open(new Context());

    expect(peer2.identityManager.identity).to.exist;
    expect(peer2.identityManager.identity!.identityKey).to.deep.eq(identity1.identityKey);
    expect(peer2.identityManager.identity!.deviceKey).to.deep.eq(identity1.deviceKey);

    // TODO(dmaretskyi): Check that identity is "alive" (space is working and can write mutations).
  });

  test('update profile', async () => {
    const { identityManager } = await setupPeer();
    await identityManager.open(new Context());
    onTestFinished(() => identityManager.close(Context.default()));

    const identity = await identityManager.createIdentity();
    expect(identity.profileDocument?.displayName).to.be.undefined;
    await identityManager.updateProfile(create(ProfileDocumentSchema, { displayName: 'Example' }));
    expect(identity.profileDocument?.displayName).to.equal('Example');
  });

  test('admit another device', async () => {
    const signalContext = new MemorySignalManagerContext();

    const peer1 = await setupPeer({ signalContext });
    const identity1 = await peer1.identityManager.createIdentity();
    peer1.networkManager.setPeerInfo(
      create(PeerSchema, {
        peerKey: identity1.deviceKey.toHex(),
        identityKey: identity1.identityKey.toHex(),
      }),
    );
    await identity1.joinNetwork(Context.default());

    const peer2 = await setupPeer({ signalContext });

    const deviceKey = await peer2.keyring.createKey();
    const controlFeedKey = await peer2.keyring.createKey();
    const dataFeedKey = await peer2.keyring.createKey();

    const credential = await identity1.getIdentityCredentialSigner().createCredential({
      subject: deviceKey,
      assertion: create(AuthorizedDeviceSchema, {
        identityKey: fromPublicKey(identity1.identityKey),
        deviceKey: fromPublicKey(deviceKey),
      }),
    });

    await identity1.controlPipeline.writer.write(credentialPayload(credential));

    const { identity: identity2, identityRecord } = await peer2.identityManager.prepareIdentity({
      identityKey: identity1.identityKey,
      deviceKey,
      haloSpaceKey: identity1.haloSpaceKey,
      haloGenesisFeedKey: identity1.haloGenesisFeedKey,
      controlFeedKey,
      dataFeedKey,
      authorizedDeviceCredential: credential,
    });
    peer2.networkManager.setPeerInfo(
      create(PeerSchema, {
        peerKey: identity2.deviceKey.toHex(),
        identityKey: identity2.identityKey.toHex(),
      }),
    );
    await identity2.joinNetwork(Context.default());

    // Identity2 is not yet ready at this point. Peer1 needs to admit peer2 device key and feed keys.
    await peer2.identityManager.acceptIdentity(identity2, identityRecord);

    // TODO(dmaretskyi): We'd also need to admit device2's feeds otherwise messages from them won't be processed by the pipeline.
    // This would mean that peer2 has replicated it's device credential chain from peer1 and is ready to issue credentials.
    await identity2.ready();

    // Connection is authenticated.
    expect(identity1.space.protocol.sessions.get(identity2.deviceKey)).to.exist;
    expect(identity1.space.protocol.sessions.get(identity2.deviceKey)?.authStatus).to.equal(AuthStatus.SUCCESS);
    expect(identity2.space.protocol.sessions.get(identity1.deviceKey)).to.exist;
    expect(identity2.space.protocol.sessions.get(identity1.deviceKey)?.authStatus).to.equal(AuthStatus.SUCCESS);
    // TODO(nf): how to check whether peer1 has written the device profile credential?
  });

  test('sets device profile', async () => {
    const signalContext = new MemorySignalManagerContext();

    const peer = await setupPeer({ signalContext });
    const identity = await peer.identityManager.createIdentity();

    // Note: Waiting for device profile credential to be processed.
    await identity.stateUpdate.waitForCount(1);

    expect(!!identity.authorizedDeviceKeys.get(identity.deviceKey)?.platform).is.true;
  });

  test('updates device profile', async () => {
    const signalContext = new MemorySignalManagerContext();

    const peer = await setupPeer({ signalContext });

    const identity = await peer.identityManager.createIdentity();

    // Note: Waiting for device profile credential to be processed.
    await identity.stateUpdate.waitForCount(1);

    const deviceProfile = identity.authorizedDeviceKeys.get(identity.deviceKey);
    expect(deviceProfile).to.exist;

    deviceProfile!.label = 'updated profile';
    await peer.identityManager.updateDeviceProfile(deviceProfile!);

    expect(identity.authorizedDeviceKeys.get(identity.deviceKey)?.label).to.equal('updated profile');
  });
});
