//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as SqlClient from 'effect/sql/SqlClient';

import { LayerStack } from '@dxos/compute-runtime';
import type * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { type Config, ConfigService } from '@dxos/config';
import { type QueryExecutorMode } from '@dxos/echo-host';
import * as Hook from '@dxos/effect/Hook';
import { type SignalManager } from '@dxos/messaging';
import { type TransportFactory } from '@dxos/network-manager';
import { Runtime_Client_QueryExecutor } from '@dxos/protocols/buf/dxos/config_pb';
import * as SqlExport from '@dxos/sql-sqlite/SqlExport';

import * as Events from '../../Events.ts';
import { type InboxRelay } from '../identity/index.ts';
import { type FeedRelay } from './feed-syncer.ts';
import { clientServiceSpecs } from './layer-specs.ts';
import { type ServiceContextRuntimeProps } from './service-stack.ts';

/** The SQL services the stack persists through; the embedder provides them beneath it. */
export type ClientServicesSqlContext = SqlClient.SqlClient | SqlExport.SqlExport;

/** Everything the stack resolves against rather than building itself. */
const AMBIENT_SERVICES = [ConfigService, Hook.Controller, SqlClient.SqlClient, SqlExport.SqlExport] as const;

export type ClientServicesStackOptions = {
  /** Overrides for the config-derived runtime props. */
  runtimeProps?: ServiceContextRuntimeProps;
  /** Overrides the config-derived signal manager; tests pass an in-memory one. */
  signalManager?: SignalManager;
  /** Overrides the WebRTC transport; tests pass the in-memory transport. */
  transportFactory?: TransportFactory;
  /** Replaces the EDGE inbox; tests share one relay between clients. */
  inboxRelay?: InboxRelay;
  /** Carries feed sync in place of EDGE; tests share one relay between clients. */
  feedRelay?: FeedRelay;
  /** @default true */
  connectionLog?: boolean;
  /**
   * Emit `NetworkingEnabled` as soon as the stack is open. Set `false` when the embedder decides
   * when connecting is safe, as the worker does so the dial cannot compete with boot RPCs.
   * @default true
   */
  autoConnect?: boolean;
  /** @see ServiceStackServices.externalRouter */
  externalRouter?: boolean;
};

/**
 * The configured query evaluation path, if any. `EchoHost` falls back to `DX_ECHO_QUERY_EXECUTOR`
 * and then to the compiled SQL executor, so an unset field stays undefined rather than defaulting
 * here — one default, at the point the option enters the host.
 */
const queryExecutorFromConfig = (config: Config): QueryExecutorMode | undefined => {
  switch (config.get('runtime.client.queryExecutor')) {
    case Runtime_Client_QueryExecutor.SQL:
      return 'sql';
    case Runtime_Client_QueryExecutor.MEMORY:
      return 'memory';
    default:
      return undefined;
  }
};

/**
 * Runtime props from config, with explicit overrides winning where defined.
 */
export const runtimePropsFromConfig = (
  config: Config,
  overrides: ServiceContextRuntimeProps = {},
): ServiceContextRuntimeProps => ({
  disableP2pReplication: config.get('runtime.client.disableP2pReplication', false),
  enableVectorIndexing: config.get('runtime.client.enableVectorIndexing', false),
  queryExecutor: queryExecutorFromConfig(config),
  automergeCredentials: config.get('runtime.client.automergeCredentials', false),
  ...Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined)),
});

/**
 * The client services stack: the {@link clientServiceSpecs} graph aggregated by a {@link LayerStack},
 * over the ambient services the embedder provides beneath it.
 *
 * Specs are built on demand — resolving a tag builds what that tag needs and nothing else — except
 * the `eager` ones (rpc registrations, lifecycle subscriptions, replicators), which this layer builds
 * as it is created, since nothing would ever ask for them. Reach a service with
 * `ServiceBroker.resolve`, which this layer provides alongside the stack; emit `Opening` and
 * `StackOpened` to boot the components, and closing the layer's scope tears everything down.
 */
export const layerClientServices = (
  options: ClientServicesStackOptions = {},
): Layer.Layer<
  LayerStack.Service | ServiceBroker.ServiceBroker,
  never,
  ClientServicesSqlContext | ConfigService | Hook.Controller
> => layerBuildEagerSpecs.pipe(Layer.provideMerge(layerSpecsFromConfig(options)));

/**
 * The {@link clientServiceSpecs} the config selects, for an embedder that aggregates them into a
 * stack of its own rather than through {@link layerClientServices}.
 */
export const clientServiceSpecsFromConfig = (
  config: Config,
  options: ClientServicesStackOptions = {},
): Service.AnyProvider[] =>
  clientServiceSpecs({
    ...runtimePropsFromConfig(config, options.runtimeProps),
    edgeFeatures: config.get('runtime.client.edgeFeatures'),
    edgeAvailable: !!config.get('runtime.services.edge.url'),
    signalManager: options.signalManager,
    transportFactory: options.transportFactory,
    inboxRelay: options.inboxRelay,
    feedRelay: options.feedRelay,
    connectionLog: options.connectionLog ?? true,
    autoConnect: options.autoConnect ?? true,
    externalRouter: options.externalRouter,
  });

/**
 * Allows outbound network activity to begin; for embedders that build the stack with
 * `autoConnect: false`.
 */
export const enableNetworking: Effect.Effect<void, never, Hook.Controller> = Hook.emit(
  Events.NetworkingEnabled,
  undefined,
);

/**
 * The stack itself. Config decides which specs the graph has, so the layer is unwrapped from an
 * effect that reads it.
 */
const layerSpecsFromConfig = (
  options: ClientServicesStackOptions,
): Layer.Layer<
  LayerStack.Service | ServiceBroker.ServiceBroker,
  never,
  ClientServicesSqlContext | ConfigService | Hook.Controller
> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const config = yield* ConfigService;
      return LayerStack.layer({ layers: clientServiceSpecsFromConfig(config, options), services: AMBIENT_SERVICES });
    }),
  );

/**
 * A spec that only registers an rpc service or subscribes to a lifecycle event provides no tag for
 * anyone to resolve, so the graph stays dormant until its slice is initialized.
 */
const layerBuildEagerSpecs: Layer.Layer<never, never, LayerStack.Service> = Layer.effectDiscard(
  Effect.gen(function* () {
    const stack = yield* LayerStack.Service;
    yield* stack.init().pipe(Effect.orDie);
  }),
);
