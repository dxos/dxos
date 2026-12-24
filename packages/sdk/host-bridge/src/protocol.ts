//
// Copyright 2026 DXOS.org
//

/** Path the dev server accepts bridge WebSockets on. */
export const HOST_PATH = '/.well-known/dx-host';

/** Query parameter naming which side a WebSocket belongs to. */
export const ROLE_PARAM = 'role';

/** Query parameter with which an app socket claims the CLI connection it was asked to serve. */
export const ACCEPT_PARAM = 'accept';

export type HostRole = 'app' | 'cli';

/** Sent to the app over its control socket for every CLI connection. */
export type ConnectRequest = { type: 'connect'; id: string };

export const isConnectRequest = (value: unknown): value is ConnectRequest =>
  typeof value === 'object' &&
  value !== null &&
  'type' in value &&
  value.type === 'connect' &&
  'id' in value &&
  typeof value.id === 'string';

/** Application close code of the bridge; the reason is shown to the user. */
export const CLOSE_UNAVAILABLE = 4404;
