//
// Copyright 2022 DXOS.org
//

import { type ClientServicesProvider } from '@dxos/client-protocol';
import { type Config } from '@dxos/config';
import { raise } from '@dxos/debug';
import { Runtime_Client_ServicesMode } from '@dxos/protocols/buf/dxos/config_pb';
import * as Coordinator from '@dxos/worker-framework/Coordinator';

import { DedicatedWorkerClientServices, type DedicatedWorkerClientServicesOptions } from './dedicated/index.ts';
import { type LocalClientServicesParams } from './local-client-services.ts';
import { fromSocket } from './socket.ts';

export type CreateClientServicesOptions = {
  /** Factory for creating a dedicated worker. Required for {@link Runtime_Client_ServicesMode.DEDICATED_WORKER}. */
  createDedicatedWorker?: DedicatedWorkerClientServicesOptions['createWorker'];
  /** Factory for creating the coordinator SharedWorker (for dedicated worker mode). Use for a custom entrypoint that e.g. initializes observability. */
  createCoordinatorWorker?: () => SharedWorker;
  /** Factory for creating an OPFS worker. */
  createOpfsWorker?: LocalClientServicesParams['createOpfsWorker'];
  /** Path to SQLite database file for persistent indexing in Node/Bun. */
  sqlitePath?: LocalClientServicesParams['sqlitePath'];
  /** Escalation hook for persistent worker-connection failures (dedicated worker mode). See {@link DedicatedWorkerClientServicesOptions.onPersistentFailure}. */
  onPersistentWorkerFailure?: DedicatedWorkerClientServicesOptions['onPersistentFailure'];
  /** How this tab hands the worker to other tabs (dedicated worker mode). See {@link DedicatedWorkerClientServicesOptions.takeover}. */
  workerTakeover?: DedicatedWorkerClientServicesOptions['takeover'];
};

const isLoopback = (hostname: string): boolean => /^(localhost|\[::1\]|127(\.\d{1,3}){3})$/.test(hostname);

/**
 * Create services from config.
 *
 * The deployment mode is chosen exclusively from `runtime.client.services_mode` (or
 * `runtime.client.remote_source` for a remote services endpoint). If the selected mode requires a
 * worker factory that was not supplied via {@link CreateClientServicesOptions}, this function
 * throws — there is no implicit fallback.
 */
export const createClientServices = async (
  config: Config,
  options: CreateClientServicesOptions = {},
): Promise<ClientServicesProvider> => {
  const {
    createDedicatedWorker,
    createCoordinatorWorker,
    createOpfsWorker,
    sqlitePath,
    onPersistentWorkerFailure,
    workerTakeover,
  } = options;

  // Remote services take precedence over running any here.
  const remote = config.values.runtime?.client?.remoteSource;
  if (remote) {
    if (!/^(wss?|ws\+unix):/.test(remote)) {
      throw new Error(
        `createClientServices: runtime.client.remote_source (${remote}) must be a ws:, wss: or ws+unix: URL.`,
      );
    }
    const token = config.values.runtime?.client?.remoteSourceAuthenticationToken;
    if (token && remote.startsWith('ws:') && !isLoopback(new URL(remote).hostname)) {
      throw new Error(
        'createClientServices: runtime.client.remote_source must be a wss: URL to send an authentication token to another machine.',
      );
    }
    return fromSocket(remote, token);
  }

  // UNSPECIFIED_SERVICES_MODE == 0, so falsy check also catches it.
  const servicesMode = config.values.runtime?.client?.servicesMode;
  if (!servicesMode) {
    throw new Error(
      'createClientServices: runtime.client.services_mode is not set; required when no remote_source is configured.',
    );
  }

  switch (servicesMode) {
    case Runtime_Client_ServicesMode.HOST: {
      // Derive sqlitePath from dataRoot when not explicitly provided (only meaningful when the
      // config selects FILE sqlite mode — LocalClientServices ignores sqlitePath otherwise).
      const dataRoot = config.values.runtime?.client?.storage?.dataRoot;
      const effectiveSqlitePath = sqlitePath ?? (dataRoot ? `${dataRoot}/sqlite.db` : undefined);
      // Loaded on demand: the in-process host drags the full service/storage stack (sqlite,
      // echo-host), which must stay out of the static graph of worker-mode apps.
      const { fromHost } = await import('./local-client-services.ts');
      return fromHost(config, { createOpfsWorker, sqlitePath: effectiveSqlitePath });
    }

    case Runtime_Client_ServicesMode.DEDICATED_WORKER: {
      if (!createDedicatedWorker) {
        throw new Error(
          'createClientServices: runtime.client.services_mode=DEDICATED_WORKER requires a createDedicatedWorker option.',
        );
      }
      const singleClientMode = config.values.runtime?.client?.singleClientMode;
      return new DedicatedWorkerClientServices({
        createWorker: createDedicatedWorker,
        createCoordinator: async () =>
          singleClientMode
            ? new Coordinator.SingleClient()
            : createCoordinatorWorker
              ? new Coordinator.SharedWorker({ createWorker: createCoordinatorWorker })
              : raise(new TypeError('createCoordinatorWorker is required when singleClientMode is false')),
        config,
        onPersistentFailure: onPersistentWorkerFailure,
        takeover: workerTakeover,
      });
    }

    default: {
      throw new Error(`createClientServices: unknown services_mode ${servicesMode}`);
    }
  }
};
