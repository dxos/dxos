//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as SqlClient from 'effect/sql/SqlClient';

import { RegisterService } from '@dxos/client-protocol';
import * as Service from '@dxos/compute/Service';
import { ConfigService, resolveTelemetryTag } from '@dxos/config';
import {
  EchoEdgeSubductionReplicatorLayer,
  EchoHostService,
  EdgeAutomergeReplicatorService,
  MeshEchoReplicatorLayer,
  MeshEchoReplicatorService,
} from '@dxos/echo-host';
import {
  EdgeClient,
  EdgeConnectionService,
  EdgeHttpClient,
  EdgeHttpClientService,
  createStubEdgeIdentity,
} from '@dxos/edge-client';
import * as Hook from '@dxos/effect/Hook';
import {
  HypercoreFactoryLayer,
  HypercoreFactoryService,
  HypercoreStorageDirectoryService,
  HypercoreStoreLayer,
  HypercoreStoreService,
} from '@dxos/feed-store';
import { KeyringApiService, SqliteKeyringLayer } from '@dxos/keyring';
import {
  EdgeSignalManager,
  MemorySignalManager,
  MemorySignalManagerContext,
  SignalManagerService,
} from '@dxos/messaging';
import { SwarmNetworkManagerService, createIceProvider, createRtcTransportFactory } from '@dxos/network-manager';
import { FeedProtocol } from '@dxos/protocols';
import {
  BlobStoreService,
  ContactsService,
  DataService,
  DevicesService,
  DevtoolsHost,
  EdgeAgentService,
  FeedService,
  IdentityService,
  InboxService,
  InvitationsService,
  LoggingService,
  MemoryService,
  NetworkService,
  QueryService,
  RdfStoreService,
  SpacesService,
  SqlService,
  SystemService,
} from '@dxos/protocols/rpc';
import { RpcRouter } from '@dxos/rpc';
import * as SqlExport from '@dxos/sql-sqlite/SqlExport';

import * as IdentityContract from '../../contracts/identity.ts';
import * as InvitationsContract from '../../contracts/invitations.ts';
import * as SpacesContract from '../../contracts/spaces.ts';
import * as Readiness from '../../Readiness.ts';
import * as SqliteStorage from '../../SqliteStorage.ts';
import { EdgeAgentManagerLayer, EdgeAgentManagerService, EdgeAgentServiceLayer } from '../agents/index.ts';
import {
  BlobReplicationLayer,
  BlobReplicationNoopLayer,
  BlobReplicationService,
  BlobStoreServiceLayer,
  LocalBlobStoreLayer,
  LocalBlobStoreService,
} from '../blobs/index.ts';
import { DevicesServiceLayer } from '../devices/index.ts';
import { DevtoolsHostImplLayer, DevtoolsHostLayer, DevtoolsHostService } from '../devtools/index.ts';
import {
  EdgeIdentityRecoveryManagerLayer,
  EdgeIdentityRecoveryManagerService,
} from '../identity/identity-recovery-manager.ts';
import {
  ContactsServiceLayer,
  IdentityLifecycleLayer,
  IdentityManagerLayer,
  IdentityServiceLayer,
  InboxServiceLayer,
} from '../identity/index.ts';
import {
  InvitationFactoriesLayer,
  InvitationsHandlerLayer,
  InvitationsHandlerService,
  InvitationsManagerLayer,
  InvitationsServiceLayer,
} from '../invitations/index.ts';
import { LoggingServiceLayer } from '../logging/index.ts';
import { IMetadataStoreService, SqliteMetadataStoreLayer } from '../metadata/index.ts';
import { NetworkServiceLayer } from '../network/index.ts';
import { valueEncoding } from '../pipeline/index.ts';
import { MemoryHostLayer, RdfHostLayer, SpaceMemories, SpaceMemoriesLayer } from '../rdf/index.ts';
import { SpaceManagerLayer, SpaceManagerService } from '../space/index.ts';
import { DataSpaceManagerLayer, SigningContextProviderLayer, SpacesServiceLayer } from '../spaces/index.ts';
import { SqlServiceLayer } from '../sql/index.ts';
import { storageWatchdogLayer } from '../storage/index.ts';
import { SystemServiceLayer } from '../system/index.ts';
import { TransportFactoryService } from './client-platform.ts';
import {
  CrossDeviceSpaceSynchronizerLayer,
  CrossDeviceSpaceSynchronizerService,
} from './cross-device-space-synchronizer.ts';
import { FeedSyncerLayer, FeedSyncerService, type SpaceMembership } from './feed-syncer.ts';
import { NetworkLifecycleLayer, SwarmNetworkManagerLayer } from './network-lifecycle.ts';
import {
  type ServiceStackServices,
  StorageMigrationService,
  echoHostLayer,
  identityProviderLayer,
  registerReplicator,
  storageLifecycleLayer,
  storageMigrationLayer,
} from './service-stack.ts';

/**
 * Subduction needs the edge clients as well as the feature flag: the flag is set in config profiles
 * that configure no edge endpoint, and requiring a tag nothing provides would prune the specs that
 * declare it — silently taking the data space manager, and every service built on it, with them.
 */
const subductionEnabled = (options: ServiceStackServices): boolean =>
  !!options.edgeFeatures?.subductionReplicator && !!options.edgeAvailable;

/**
 * The client stack as a list of {@link Service.AnyProvider}s for a `LayerStack` to aggregate: each
 * spec declares the tags it needs and the tags it provides, so build order — and which specs are
 * built at all — follows from the graph rather than from a hand-written `provideMerge` chain.
 *
 * Two conventions carry the behaviour the chain used to encode:
 *
 * - A spec whose point is a side effect provides no tag for anyone to request (a lifecycle
 *   subscription, an rpc registration, a replicator attaching itself to the echo host), so it is
 *   `eager`.
 * - Anything conditional is conditional *within* a spec: a spec that needs the edge requires the
 *   edge tags, which the embedder supplies ambiently only with an endpoint configured, and an
 *   unsatisfied requirement prunes the spec. Option-driven choices (p2p replication, subduction)
 *   are made inside the spec body.
 *
 * The embedder supplies {@link ConfigService}, {@link Hook.Controller}, the SQL services, the
 * platform inputs and — when configured — the edge clients as the stack's ambient services.
 */
/**
 * The client stack as {@link Service.AnyProvider}s for a `LayerStack` to aggregate: each spec
 * declares the tags it needs and the tags it provides, so build order — and which specs are built at
 * all — follows from the graph rather than from a hand-written `provideMerge` chain.
 *
 * Two conventions carry the behaviour the chain used to encode:
 *
 * - A spec whose point is a side effect provides no tag for anyone to request (a lifecycle
 *   subscription, an rpc registration, a replicator attaching itself to the echo host), so it is
 *   `eager`.
 * - Anything conditional is conditional *within* a spec: a spec that needs the edge requires the
 *   edge tags, which the embedder supplies ambiently only with an endpoint configured, and an
 *   unsatisfied requirement prunes the spec. Option-driven choices (p2p replication, subduction)
 *   pick which specs {@link clientServiceSpecs} returns.
 *
 * The embedder supplies {@link ConfigService}, {@link Hook.Controller}, the SQL services, the
 * platform inputs and — when configured — the edge clients as the stack's ambient services.
 */

//
// Platform inputs. These were a layer the embedder provided beneath the stack; as specs the edge
// clients are conditional like any other spec rather than an ambient service that may or may not be
// there, which is what lets the stack declare its ambient requirements as tags.
//

/** Only included with a configured endpoint, so the tag exists exactly when the client does. */
export const EdgeConnectionSpec = Service.provide(EdgeConnectionService, {
  lifecycle: 'application',
  requires: [ConfigService],
  make: () =>
    Layer.effect(
      EdgeConnectionService,
      Effect.gen(function* () {
        const config = yield* ConfigService;
        // Dialing is driven by `NetworkingEnabled` rather than open, so boot RPCs are not competing
        // with the outbound connection.
        return new EdgeClient(createStubEdgeIdentity(), {
          socketEndpoint: config.get('runtime.services.edge.url')!,
          clientTag: resolveTelemetryTag(config),
          deferConnect: true,
        });
      }),
    ),
});

/** Only included with a configured endpoint, so the tag exists exactly when the client does. */
export const EdgeHttpClientSpec = Service.provide(EdgeHttpClientService, {
  lifecycle: 'application',
  requires: [ConfigService],
  make: () =>
    Layer.effect(
      EdgeHttpClientService,
      Effect.gen(function* () {
        const config = yield* ConfigService;
        return new EdgeHttpClient(config.get('runtime.services.edge.url')!, { clientTag: resolveTelemetryTag(config) });
      }),
    ),
});

export const SignalManagerSpec = (options: ServiceStackServices) => {
  const signalManager = options.signalManager;
  if (signalManager) {
    return Service.provide(SignalManagerService, {
      lifecycle: 'application',
      make: () => Layer.succeed(SignalManagerService, signalManager),
    });
  }
  // Edge is the only real signaling transport; without it there is no cross-process signaling, so
  // the spec takes the edge connection exactly when one will exist.
  const edgeSignaling = !!options.edgeFeatures?.signaling && !!options.edgeAvailable;
  return Service.provide(SignalManagerService, {
    lifecycle: 'application',
    requires: edgeSignaling ? [EdgeConnectionService] : [],
    make: () =>
      edgeSignaling
        ? Layer.effect(
            SignalManagerService,
            Effect.map(EdgeConnectionService, (edgeConnection) => new EdgeSignalManager({ edgeConnection })),
          )
        : Layer.sync(SignalManagerService, () => new MemorySignalManager(new MemorySignalManagerContext())),
  });
};

export const TransportFactorySpec = (options: ServiceStackServices) => {
  const transportFactory = options.transportFactory;
  if (transportFactory) {
    return Service.provide(TransportFactoryService, {
      lifecycle: 'application',
      make: () => Layer.succeed(TransportFactoryService, transportFactory),
    });
  }
  return Service.provide(TransportFactoryService, {
    lifecycle: 'application',
    requires: [ConfigService],
    make: () =>
      Layer.effect(
        TransportFactoryService,
        Effect.gen(function* () {
          const config = yield* ConfigService;
          const iceProviders = config.get('runtime.services.iceProviders');
          return createRtcTransportFactory(
            { iceServers: config.get('runtime.services.ice') },
            iceProviders && createIceProvider(iceProviders),
          );
        }),
      ),
  });
};

//
// Storage.
//

export const SqliteStorageSpec = Service.provide(SqliteStorage.SqliteStorageService, {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient],
  make: () => SqliteStorage.SqliteStorageLayer(),
});

export const HypercoreStorageDirectorySpec = Service.provide(HypercoreStorageDirectoryService, {
  lifecycle: 'application',
  requires: [SqliteStorage.SqliteStorageService],
  make: () => SqliteStorage.HypercoreStorageDirectoryLayer(),
});

export const KeyringSpec = Service.provide(KeyringApiService, {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient],
  make: () => SqliteKeyringLayer(),
});

export const MetadataStoreSpec = Service.provide(IMetadataStoreService, {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient],
  make: () => SqliteMetadataStoreLayer(),
});

export const HypercoreFactorySpec = Service.provide(HypercoreFactoryService, {
  lifecycle: 'application',
  requires: [KeyringApiService, HypercoreStorageDirectoryService],
  make: () => HypercoreFactoryLayer({ hypercore: { valueEncoding, stats: true } }),
});

export const HypercoreStoreSpec = Service.provide(HypercoreStoreService, {
  lifecycle: 'application',
  requires: [HypercoreFactoryService],
  make: () => HypercoreStoreLayer(),
});

export const StorageMigrationSpec = Service.provide(StorageMigrationService, {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient],
  make: () => storageMigrationLayer,
});

export const StorageWatchdogSpec = Service.sideEffect('@dxos/client-services/StorageWatchdog', {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient, Hook.Controller],
  make: () => storageWatchdogLayer(),
});

export const StorageLifecycleSpec = Service.sideEffect('@dxos/client-services/StorageLifecycle', {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient, StorageMigrationService, IMetadataStoreService, Hook.Controller],
  make: () => storageLifecycleLayer,
});

//
// Network.
//

export const StackReadinessSpec = Service.provide(Readiness.StackReadinessService, {
  lifecycle: 'application',
  requires: [Hook.Controller],
  make: () => Readiness.StackReadinessLayer,
});

export const SwarmNetworkManagerSpec = (options: ServiceStackServices) =>
  Service.provide(SwarmNetworkManagerService, {
    lifecycle: 'application',
    requires: [SignalManagerService, TransportFactoryService],
    make: () => SwarmNetworkManagerLayer({ connectionLog: options.connectionLog }),
  });

export const NetworkLifecycleSpec = (options: ServiceStackServices) =>
  Service.sideEffect('@dxos/client-services/NetworkLifecycle', {
    lifecycle: 'application',
    requires: [Hook.Controller, SwarmNetworkManagerService, IdentityContract.ManagerService, SignalManagerService],
    make: () => NetworkLifecycleLayer({ autoConnect: options.autoConnect }),
  });

//
// Identity and spaces.
//

export const SpaceManagerSpec = (options: ServiceStackServices) =>
  Service.provide(SpaceManagerService, {
    lifecycle: 'application',
    requires: [Hook.Controller, HypercoreStoreService, SwarmNetworkManagerService, IMetadataStoreService],
    make: () => SpaceManagerLayer({ disableP2pReplication: options.disableP2pReplication }),
  });

export const IdentityManagerSpec = (options: ServiceStackServices) =>
  Service.provide(IdentityContract.ManagerService, {
    lifecycle: 'application',
    requires: [Hook.Controller, IMetadataStoreService, KeyringApiService, HypercoreStoreService, SpaceManagerService],
    make: () =>
      IdentityManagerLayer({
        devicePresenceOfflineTimeout: options.devicePresenceOfflineTimeout,
        devicePresenceAnnounceInterval: options.devicePresenceAnnounceInterval,
        edgeFeatures: options.edgeFeatures,
        automergeCredentials: options.automergeCredentials,
        isNativeApp: options.isNativeApp,
      }),
  });

export const IdentityProviderSpec = Service.provide(IdentityContract.ProviderService, {
  lifecycle: 'application',
  requires: [IdentityContract.ManagerService],
  make: () => identityProviderLayer,
});

export const EdgeIdentityRecoverySpec = Service.provide(EdgeIdentityRecoveryManagerService, {
  lifecycle: 'application',
  requires: [KeyringApiService, IdentityContract.ManagerService],
  make: () => EdgeIdentityRecoveryManagerLayer(),
});

export const IdentityLifecycleSpec = Service.provide(IdentityContract.LifecycleService, {
  lifecycle: 'application',
  requires: [Hook.Controller, IdentityContract.ManagerService, EdgeIdentityRecoveryManagerService],
  make: () => IdentityLifecycleLayer,
});

export const SigningContextProviderSpec = Service.provide(SpacesContract.SigningContextProviderService, {
  lifecycle: 'application',
  requires: [IdentityContract.ProviderService],
  make: () => SigningContextProviderLayer,
});

// The edge client is required only when configured, so the handler is built after it rather than
// finding it absent; without it, edge-assisted admission is simply unavailable.
export const InvitationsHandlerSpec = (options: ServiceStackServices) =>
  Service.provide(InvitationsHandlerService, {
    lifecycle: 'application',
    requires: [SwarmNetworkManagerService, ...(options.edgeAvailable ? [EdgeHttpClientService] : [])],
    make: () => InvitationsHandlerLayer({ connectionProps: options.invitationConnectionDefaultProps }),
  });

export const InvitationsManagerSpec = Service.provide(InvitationsContract.ManagerService, {
  lifecycle: 'application',
  requires: [Hook.Controller, InvitationsHandlerService, IMetadataStoreService],
  make: () => InvitationsManagerLayer(),
});

export const EchoHostSpec = (options: ServiceStackServices) =>
  Service.provide(EchoHostService, {
    lifecycle: 'application',
    requires: [Hook.Controller, IdentityContract.ManagerService, SpaceManagerService, SqlClient.SqlClient],
    make: () =>
      echoHostLayer({
        useSubduction: options.edgeFeatures?.subductionReplicator,
        queryExecutor: options.queryExecutor,
      }),
  });

export const DataSpaceManagerSpec = (options: ServiceStackServices) =>
  Service.provide(SpacesContract.ManagerService, {
    lifecycle: 'application',
    requires: [
      Hook.Controller,
      SpaceManagerService,
      IMetadataStoreService,
      KeyringApiService,
      SpacesContract.SigningContextProviderService,
      HypercoreStoreService,
      EchoHostService,
      InvitationsContract.ManagerService,
      // Read with `Effect.serviceOption`, so each is required only where it is also provided.
      ...(options.disableP2pReplication ? [] : [MeshEchoReplicatorService]),
      ...(subductionEnabled(options) ? [EdgeAutomergeReplicatorService] : []),
    ],
    make: () => DataSpaceManagerLayer({ runtimeProps: options, edgeFeatures: options.edgeFeatures }),
  });

export const InvitationFactoriesSpec = Service.sideEffect('@dxos/client-services/InvitationFactories', {
  lifecycle: 'application',
  requires: [
    InvitationsContract.ManagerService,
    IdentityContract.ManagerService,
    IdentityContract.LifecycleService,
    KeyringApiService,
    SpacesContract.ManagerService,
    SpacesContract.SigningContextProviderService,
  ],
  make: () => InvitationFactoriesLayer,
});

// The edge client is required only when configured, so the manager is built after it rather than
// finding it absent; without it, it stays dormant (see `EdgeAgentManager._open`).
export const EdgeAgentManagerSpec = (options: ServiceStackServices) =>
  Service.provide(EdgeAgentManagerService, {
    lifecycle: 'application',
    requires: [
      Hook.Controller,
      SpacesContract.ManagerService,
      IdentityContract.ProviderService,
      ...(options.edgeAvailable ? [EdgeHttpClientService] : []),
    ],
    make: () => EdgeAgentManagerLayer({ edgeFeatures: options.edgeFeatures }),
  });

// Eager: nothing asks for its tag — it exists to subscribe to space changes across devices.
export const CrossDeviceSpaceSynchronizerSpec = Service.provide(CrossDeviceSpaceSynchronizerService, {
  lifecycle: 'application',
  requires: [Hook.Controller, SpacesContract.ManagerService],
  eager: true,
  make: () => CrossDeviceSpaceSynchronizerLayer,
});

//
// Replication. Each replicator provides its own tag as well as registering itself with the echo
// host, because `SpacesContract.Manager` reads both tags with `Effect.serviceOption` to decide which
// replication paths a space gets. The ones that need the edge are pruned without it.
//

export const MeshReplicatorSpec = Service.provide(MeshEchoReplicatorService, {
  lifecycle: 'application',
  make: () => MeshEchoReplicatorLayer(),
});

export const MeshReplicatorRegistrationSpec = Service.sideEffect('@dxos/client-services/MeshReplicatorRegistration', {
  lifecycle: 'application',
  requires: [MeshEchoReplicatorService, EchoHostService, Hook.Controller],
  make: () => registerReplicator(MeshEchoReplicatorService),
});

export const EdgeSubductionReplicatorSpec = Service.provide(EdgeAutomergeReplicatorService, {
  lifecycle: 'application',
  requires: [EdgeConnectionService, EdgeHttpClientService],
  make: () => EchoEdgeSubductionReplicatorLayer(),
});

/**
 * Hands the identity manager the edge services its HALO needs to adopt a root edge holds and to
 * replicate the HALO documents; they depend on the identity, so they cannot be constructor arguments.
 */
export const IdentityEdgeServicesSpec = (options: ServiceStackServices) =>
  Service.sideEffect('@dxos/client-services/IdentityEdgeServices', {
    lifecycle: 'application',
    requires: [
      IdentityContract.ManagerService,
      EdgeHttpClientService,
      // Read with `Effect.serviceOption`, so it is required only where it is also provided.
      ...(subductionEnabled(options) ? [EdgeAutomergeReplicatorService] : []),
    ],
    make: () =>
      Layer.effectDiscard(
        Effect.gen(function* () {
          const identityManager = yield* IdentityContract.ManagerService;
          const edgeHttpClient = yield* EdgeHttpClientService;
          const echoEdgeReplicator = yield* Effect.serviceOption(EdgeAutomergeReplicatorService);
          yield* Effect.promise(() =>
            identityManager.setEdgeServices({
              edgeHttpClient,
              echoEdgeReplicator: Option.getOrUndefined(echoEdgeReplicator),
            }),
          );
        }),
      ),
  });

export const EdgeSubductionReplicatorRegistrationSpec = Service.sideEffect(
  '@dxos/client-services/EdgeSubductionReplicatorRegistration',
  {
    lifecycle: 'application',
    requires: [EdgeAutomergeReplicatorService, EchoHostService, Hook.Controller],
    make: () => registerReplicator(EdgeAutomergeReplicatorService),
  },
);

const feedSyncerOptions = {
  peerId: '',
  syncNamespaces: [
    FeedProtocol.WellKnownNamespaces.data,
    FeedProtocol.WellKnownNamespaces.trace,
    // A space's memory replicates through its fact feed, which EDGE's memory follows as a replica.
    FeedProtocol.WellKnownNamespaces.facts,
  ],
};

/** Reads the managers on each call, since a client gets its identity and spaces after its services. */
const createSpaceMembership = (
  identityManager: IdentityContract.Manager,
  spaceManager: SpacesContract.Manager,
): SpaceMembership => ({
  get identityKey() {
    return identityManager.identity?.identityKey;
  },
  getMemberRole: (spaceId, identityKey) => {
    // The HALO space is not among the data spaces, but its feeds sync the same way.
    const haloSpace = identityManager.identity?.space;
    const spaceState =
      haloSpace?.id === spaceId
        ? haloSpace.spaceState
        : [...spaceManager.spaces.values()].find((space) => space.id === spaceId)?.inner.spaceState;
    return spaceState?.getMemberRole(identityKey);
  },
});

/** Syncs feeds through the relay when a test passes one, else through EDGE. */
export const FeedSyncerSpec = ({ feedRelay }: ServiceStackServices) =>
  feedRelay
    ? Service.provide(FeedSyncerService, {
        lifecycle: 'application',
        requires: [
          Hook.Controller,
          SqlClient.SqlClient,
          EchoHostService,
          IdentityContract.ManagerService,
          SpacesContract.ManagerService,
        ],
        eager: true,
        make: () =>
          FeedSyncerLayer(
            Effect.gen(function* () {
              const identityManager = yield* IdentityContract.ManagerService;
              const spaceManager = yield* SpacesContract.ManagerService;
              return feedRelay.connect(createSpaceMembership(identityManager, spaceManager));
            }),
            feedSyncerOptions,
          ),
      })
    : Service.provide(FeedSyncerService, {
        lifecycle: 'application',
        requires: [Hook.Controller, SqlClient.SqlClient, EchoHostService, EdgeConnectionService],
        eager: true,
        make: () => FeedSyncerLayer(EdgeConnectionService, feedSyncerOptions),
      });

//
// RPC services. Each handler keeps its own tag, and its registration with the router is a separate
// spec — eager, because a registration provides nothing for anyone to ask for.
//

export const RpcRouterSpec = Service.provide(RpcRouter.RpcRouter, {
  lifecycle: 'application',
  make: () => RpcRouter.layer,
});

export const SystemServiceSpec = Service.provide(SystemService.Tag, {
  lifecycle: 'application',
  requires: [
    RpcRouter.RpcRouter,
    ConfigService,
    Hook.Controller,
    IdentityContract.ManagerService,
    SpacesContract.ManagerService,
    SwarmNetworkManagerService,
  ],
  make: () => SystemServiceLayer,
});

export const SystemServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/SystemServiceRegistration', {
  lifecycle: 'application',
  requires: [SystemService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(SystemService.Rpcs, SystemService.Tag),
});

export const IdentityServiceSpec = Service.provide(IdentityService.Tag, {
  lifecycle: 'application',
  requires: [
    Hook.Controller,
    IdentityContract.ManagerService,
    IdentityContract.LifecycleService,
    EdgeIdentityRecoveryManagerService,
    KeyringApiService,
    SpacesContract.ManagerService,
    SqlClient.SqlClient,
    EchoHostService,
  ],
  make: () => IdentityServiceLayer,
});

export const IdentityServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/IdentityServiceRegistration', {
  lifecycle: 'application',
  requires: [IdentityService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(IdentityService.Rpcs, IdentityService.Tag),
});

export const ContactsServiceSpec = Service.provide(ContactsService.Tag, {
  lifecycle: 'application',
  requires: [
    IdentityContract.ManagerService,
    SpaceManagerService,
    SpacesContract.ManagerService,
    Readiness.StackReadinessService,
  ],
  make: () => ContactsServiceLayer,
});

export const ContactsServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/ContactsServiceRegistration', {
  lifecycle: 'application',
  requires: [ContactsService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(ContactsService.Rpcs, ContactsService.Tag),
});

// The edge tags are required only when configured, so the service is built after them rather than
// finding them absent; without them (and without a test relay) it still serves an empty inbox.
export const InboxServiceSpec = (options: ServiceStackServices) =>
  Service.provide(InboxService.Tag, {
    lifecycle: 'application',
    requires: [
      IdentityContract.ManagerService,
      ...(options.edgeAvailable && !options.inboxRelay ? [EdgeHttpClientService, EdgeConnectionService] : []),
    ],
    make: () => InboxServiceLayer({ relay: options.inboxRelay }),
  });

export const InboxServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/InboxServiceRegistration', {
  lifecycle: 'application',
  requires: [InboxService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(InboxService.Rpcs, InboxService.Tag),
});

export const InvitationsServiceSpec = Service.provide(InvitationsService.Tag, {
  lifecycle: 'application',
  requires: [InvitationsContract.ManagerService],
  make: () => InvitationsServiceLayer,
});

export const InvitationsServiceRegistrationSpec = Service.sideEffect(
  '@dxos/client-services/InvitationsServiceRegistration',
  {
    lifecycle: 'application',
    requires: [InvitationsService.Tag, RpcRouter.RpcRouter],
    make: () => RegisterService(InvitationsService.Rpcs, InvitationsService.Tag),
  },
);

export const DevicesServiceSpec = Service.provide(DevicesService.Tag, {
  lifecycle: 'application',
  requires: [IdentityContract.ManagerService],
  make: () => DevicesServiceLayer,
});

export const DevicesServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/DevicesServiceRegistration', {
  lifecycle: 'application',
  requires: [DevicesService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(DevicesService.Rpcs, DevicesService.Tag),
});

export const SpacesServiceSpec = Service.provide(SpacesService.Tag, {
  lifecycle: 'application',
  requires: [
    IdentityContract.ManagerService,
    SpaceManagerService,
    EchoHostService,
    SpacesContract.ManagerService,
    Readiness.StackReadinessService,
  ],
  make: () => SpacesServiceLayer,
});

export const SpacesServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/SpacesServiceRegistration', {
  lifecycle: 'application',
  requires: [SpacesService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(SpacesService.Rpcs, SpacesService.Tag),
});

export const NetworkServiceSpec = Service.provide(NetworkService.Tag, {
  lifecycle: 'application',
  requires: [SwarmNetworkManagerService, SignalManagerService],
  make: () => NetworkServiceLayer,
});

export const NetworkServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/NetworkServiceRegistration', {
  lifecycle: 'application',
  requires: [NetworkService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(NetworkService.Rpcs, NetworkService.Tag),
});

export const EdgeAgentServiceSpec = Service.provide(EdgeAgentService.Tag, {
  lifecycle: 'application',
  requires: [EdgeAgentManagerService, Readiness.StackReadinessService],
  make: () => EdgeAgentServiceLayer,
});

export const EdgeAgentServiceRegistrationSpec = Service.sideEffect(
  '@dxos/client-services/EdgeAgentServiceRegistration',
  {
    lifecycle: 'application',
    requires: [EdgeAgentService.Tag, RpcRouter.RpcRouter],
    make: () => RegisterService(EdgeAgentService.Rpcs, EdgeAgentService.Tag),
  },
);

//
// Data, query and feed: thin projections of the echo host rather than package-local impls.
//

export const DataServiceSpec = Service.provide(DataService.Tag, {
  lifecycle: 'application',
  requires: [EchoHostService],
  make: () =>
    Layer.effect(
      DataService.Tag,
      Effect.map(EchoHostService, (echoHost) => echoHost.dataService),
    ),
});

export const DataServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/DataServiceRegistration', {
  lifecycle: 'application',
  requires: [DataService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(DataService.Rpcs, DataService.Tag),
});

export const QueryServiceSpec = Service.provide(QueryService.Tag, {
  lifecycle: 'application',
  requires: [EchoHostService],
  make: () =>
    Layer.effect(
      QueryService.Tag,
      Effect.map(EchoHostService, (echoHost) => echoHost.queryService),
    ),
});

export const QueryServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/QueryServiceRegistration', {
  lifecycle: 'application',
  requires: [QueryService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(QueryService.Rpcs, QueryService.Tag),
});

export const FeedServiceSpec = Service.provide(FeedService.Tag, {
  lifecycle: 'application',
  requires: [EchoHostService],
  make: () =>
    Layer.effect(
      FeedService.Tag,
      Effect.map(EchoHostService, (echoHost) => echoHost.feedService),
    ),
});

export const FeedServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/FeedServiceRegistration', {
  lifecycle: 'application',
  requires: [FeedService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(FeedService.Rpcs, FeedService.Tag),
});

export const LoggingServiceSpec = Service.provide(LoggingService.Tag, {
  lifecycle: 'application',
  make: () => LoggingServiceLayer,
});

export const LoggingServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/LoggingServiceRegistration', {
  lifecycle: 'application',
  requires: [LoggingService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(LoggingService.Rpcs, LoggingService.Tag),
});

export const DevtoolsHostImplSpec = Service.provide(DevtoolsHostService, {
  lifecycle: 'application',
  requires: [
    ConfigService,
    KeyringApiService,
    HypercoreStoreService,
    SpaceManagerService,
    IMetadataStoreService,
    SpacesContract.ManagerService,
    Readiness.StackReadinessService,
    SignalManagerService,
    SwarmNetworkManagerService,
    SqlClient.SqlClient,
    SqlExport.SqlExport,
  ],
  make: () => DevtoolsHostImplLayer,
});

export const DevtoolsHostSpec = Service.provide(DevtoolsHost.Tag, {
  lifecycle: 'application',
  requires: [DevtoolsHostService],
  make: () => DevtoolsHostLayer,
});

export const SqlServiceSpec = Service.provide(SqlService.Tag, {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient],
  make: () => SqlServiceLayer,
});

export const SqlServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/SqlServiceRegistration', {
  lifecycle: 'application',
  requires: [SqlService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(SqlService.Rpcs, SqlService.Tag),
});

export const SpaceMemoriesSpec = Service.provide(SpaceMemories, {
  lifecycle: 'application',
  requires: [EchoHostService, SqlClient.SqlClient],
  make: () => SpaceMemoriesLayer,
});

export const RdfStoreServiceSpec = Service.provide(RdfStoreService.Tag, {
  lifecycle: 'application',
  requires: [SpaceMemories],
  make: () => RdfHostLayer,
});

export const MemoryServiceSpec = Service.provide(MemoryService.Tag, {
  lifecycle: 'application',
  requires: [SpaceMemories],
  make: () => MemoryHostLayer,
});

export const MemoryServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/MemoryServiceRegistration', {
  lifecycle: 'application',
  requires: [MemoryService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(MemoryService.Rpcs, MemoryService.Tag),
});

export const RdfStoreServiceRegistrationSpec = Service.sideEffect('@dxos/client-services/RdfStoreServiceRegistration', {
  lifecycle: 'application',
  requires: [RdfStoreService.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(RdfStoreService.Rpcs, RdfStoreService.Tag),
});

export const LocalBlobStoreSpec = Service.provide(LocalBlobStoreService, {
  lifecycle: 'application',
  requires: [SqlClient.SqlClient],
  make: () => LocalBlobStoreLayer,
});

/** Replicates with the edge only when one is configured; without it, blobs live on this device alone. */
export const BlobReplicationSpec = (options: ServiceStackServices) =>
  options.edgeAvailable
    ? Service.provide(BlobReplicationService, {
        lifecycle: 'application',
        requires: [LocalBlobStoreService, EdgeHttpClientService, Hook.Controller],
        make: () => BlobReplicationLayer,
      })
    : Service.provide(BlobReplicationService, {
        lifecycle: 'application',
        requires: [LocalBlobStoreService],
        make: () => BlobReplicationNoopLayer,
      });

export const BlobStoreServiceSpec = Service.provide(BlobStoreService.Tag, {
  lifecycle: 'application',
  requires: [LocalBlobStoreService, BlobReplicationService],
  make: () => BlobStoreServiceLayer,
});

export const BlobStoreServiceRegistrationSpec = Service.sideEffect(
  '@dxos/client-services/BlobStoreServiceRegistration',
  {
    lifecycle: 'application',
    requires: [BlobStoreService.Tag, RpcRouter.RpcRouter],
    make: () => RegisterService(BlobStoreService.Rpcs, BlobStoreService.Tag),
  },
);

export const DevtoolsHostRegistrationSpec = Service.sideEffect('@dxos/client-services/DevtoolsHostRegistration', {
  lifecycle: 'application',
  requires: [DevtoolsHost.Tag, RpcRouter.RpcRouter],
  make: () => RegisterService(DevtoolsHost.Rpcs, DevtoolsHost.Tag),
});

/**
 * Every spec the client stack is built from, with the option-driven ones applied.
 */
export const clientServiceSpecs = (options: ServiceStackServices): Service.AnyProvider[] => [
  ...(options.edgeAvailable ? [EdgeConnectionSpec, EdgeHttpClientSpec] : []),
  SignalManagerSpec(options),
  TransportFactorySpec(options),

  SqliteStorageSpec,
  HypercoreStorageDirectorySpec,
  KeyringSpec,
  MetadataStoreSpec,
  HypercoreFactorySpec,
  HypercoreStoreSpec,
  StorageMigrationSpec,
  StorageLifecycleSpec,
  StorageWatchdogSpec,

  StackReadinessSpec,
  SwarmNetworkManagerSpec(options),
  NetworkLifecycleSpec(options),

  SpaceManagerSpec(options),
  IdentityManagerSpec(options),
  IdentityProviderSpec,
  EdgeIdentityRecoverySpec,
  IdentityLifecycleSpec,
  SigningContextProviderSpec,
  InvitationsHandlerSpec(options),
  InvitationsManagerSpec,
  EchoHostSpec(options),
  DataSpaceManagerSpec(options),
  InvitationFactoriesSpec,
  EdgeAgentManagerSpec(options),
  CrossDeviceSpaceSynchronizerSpec,

  ...(options.disableP2pReplication ? [] : [MeshReplicatorSpec, MeshReplicatorRegistrationSpec]),
  ...(subductionEnabled(options) ? [EdgeSubductionReplicatorSpec, EdgeSubductionReplicatorRegistrationSpec] : []),
  ...(options.edgeAvailable ? [IdentityEdgeServicesSpec(options)] : []),
  FeedSyncerSpec(options),

  ...(options.externalRouter ? [] : [RpcRouterSpec]),
  SystemServiceSpec,
  SystemServiceRegistrationSpec,
  IdentityServiceSpec,
  IdentityServiceRegistrationSpec,
  ContactsServiceSpec,
  ContactsServiceRegistrationSpec,
  InboxServiceSpec(options),
  InboxServiceRegistrationSpec,
  InvitationsServiceSpec,
  InvitationsServiceRegistrationSpec,
  DevicesServiceSpec,
  DevicesServiceRegistrationSpec,
  SpacesServiceSpec,
  SpacesServiceRegistrationSpec,
  NetworkServiceSpec,
  NetworkServiceRegistrationSpec,
  EdgeAgentServiceSpec,
  EdgeAgentServiceRegistrationSpec,
  DataServiceSpec,
  DataServiceRegistrationSpec,
  QueryServiceSpec,
  QueryServiceRegistrationSpec,
  FeedServiceSpec,
  FeedServiceRegistrationSpec,
  LoggingServiceSpec,
  LoggingServiceRegistrationSpec,
  SqlServiceSpec,
  SqlServiceRegistrationSpec,
  SpaceMemoriesSpec,
  RdfStoreServiceSpec,
  RdfStoreServiceRegistrationSpec,
  MemoryServiceSpec,
  MemoryServiceRegistrationSpec,
  LocalBlobStoreSpec,
  BlobReplicationSpec(options),
  BlobStoreServiceSpec,
  BlobStoreServiceRegistrationSpec,
  DevtoolsHostImplSpec,
  DevtoolsHostSpec,
  DevtoolsHostRegistrationSpec,
];
