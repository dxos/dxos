//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as HttpClient from 'effect/http/HttpClient';
import type * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as ReadOnly from '@dxos/app-toolkit/ReadOnly';
import { EdgeAiHttpClient, EdgeHttpClient } from '@dxos/edge-client';
import { invariant } from '@dxos/invariant';

import { ClientCapabilities } from '#types';

export type Handle = {
  /** The authenticated EDGE client, created on the first AI request. */
  readonly get: () => EdgeHttpClient;
  /** Stops following identity changes. */
  readonly dispose: () => void;
};

/**
 * The EDGE entrypoint AI requests go to: the one above `services.ai.server` (the AI route itself, `<edge>/ai`) when
 * the config sets it, else the client's EDGE.
 */
export const url = (services?: { ai?: { server?: string }; edge?: { url?: string } }): string | undefined =>
  services?.ai?.server?.replace(/\/ai\/?$/, '') ?? services?.edge?.url;

/**
 * The EDGE client AI requests go through. Resolved lazily, on the first request: AI providers are set up
 * before the Client capability and the user's identity exist, so requiring them up front would throw.
 */
export const make = (manager: CapabilityManager.CapabilityManager): Handle => {
  let edgeClient: EdgeHttpClient | undefined;
  let unsubscribe: (() => void) | undefined;
  const get = (): EdgeHttpClient => {
    if (!edgeClient) {
      invariant(!ReadOnly.isActive(manager), 'A read-only host makes no AI requests.');
      const [client] = manager.getAll(ClientCapabilities.Client);
      invariant(client, 'Client capability is required for edge AI requests.');
      const [haloIdentity] = manager.getAll(ClientCapabilities.IdentityService);
      invariant(haloIdentity, 'HALO identity capability is required for edge AI requests.');
      const edgeUrl = url(client.config.values.runtime?.services);
      invariant(edgeUrl, 'EDGE services are not configured.');
      const created = new EdgeHttpClient(edgeUrl);
      const updateIdentity = () => {
        const edgeIdentity = haloIdentity.getEdgeIdentity();
        if (Option.isSome(edgeIdentity)) {
          created.setIdentity(edgeIdentity.value);
        }
      };
      updateIdentity();
      unsubscribe = haloIdentity.subscribe(updateIdentity);
      edgeClient = created;
    }
    return edgeClient;
  };
  return { get, dispose: () => unsubscribe?.() };
};

/** Requests to EDGE's AI protocol routes over `handle`; the host of a request's URL is ignored, only its path is used. */
export const protocolLayer = (handle: Handle): Layer.Layer<HttpClient.HttpClient> =>
  EdgeAiHttpClient.layer(handle.get, { service: 'protocol' });
