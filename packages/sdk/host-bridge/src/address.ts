//
// Copyright 2026 DXOS.org
//

import { DX_STATE } from '@dxos/client-protocol';
import { BaseError } from '@dxos/errors';

import { HOST_PATH, ROLE_PARAM } from './protocol.ts';

export class InvalidHostError extends BaseError.extend('InvalidHostError', 'Invalid DX_HOST.') {}

/** Where `DX_HOST` points: the `remoteSource` URL of its client services, and the form shown to the user. */
export type HostAddress = { url: string; label: string };

const FORMATS =
  'Use the URL of a Composer dev server (http://localhost:5173), the name of a desktop app (composer), or unix:///path/to.sock.';

/** Socket the desktop app of this name listens on (see `dx_host.rs`). */
export const getSocketPath = (name: string, stateDir = DX_STATE): string => `${stateDir}/run/${name}.sock`;

const webSocketAddress = (value: string): HostAddress => {
  let url: URL;
  try {
    url = new URL(value);
  } catch (cause) {
    throw new InvalidHostError({ message: `Invalid DX_HOST "${value}". ${FORMATS}`, cause });
  }
  const secure = url.protocol === 'https:' || url.protocol === 'wss:';
  return {
    url: `${secure ? 'wss' : 'ws'}://${url.host}${HOST_PATH}?${ROLE_PARAM}=cli`,
    label: `${secure ? 'https' : 'http'}://${url.host}`,
  };
};

/** The form of a WebSocket over a unix socket that both `ws` and Bun take: the path of the socket, then of the URL. */
const socketAddress = (path: string, label: string): HostAddress => ({
  url: `ws+unix://${path}:${HOST_PATH}?${ROLE_PARAM}=cli`,
  label,
});

/** Parses a `DX_HOST` value. */
export const parseHostAddress = (input: string, stateDir = DX_STATE): HostAddress => {
  const value = input.trim();
  if (/^(https?|wss?):\/\//i.test(value)) {
    return webSocketAddress(value);
  }
  if (value.startsWith('unix://')) {
    const path = value.slice('unix://'.length);
    if (path.startsWith('/')) {
      return socketAddress(path, value);
    }
  } else if (/^(\[[0-9a-f:]+\]|[a-z0-9.-]+):\d+$/i.test(value)) {
    return webSocketAddress(`http://${value}`);
  } else if (/^[a-z][a-z0-9-]*$/i.test(value) && !/^(true|false)$/i.test(value)) {
    // Composer itself reads a boolean `DX_HOST`, so a leaked one must not be taken for an app name.
    return socketAddress(getSocketPath(value, stateDir), value);
  }
  throw new InvalidHostError({ message: `Invalid DX_HOST "${value}". ${FORMATS}` });
};
