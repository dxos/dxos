//
// Copyright 2026 DXOS.org
//

export { type HostAddress, InvalidHostError, getSocketPath, parseHostAddress } from './address.ts';
export {
  type HostedServices,
  type RegisterDevServerHostOptions,
  type RegisterTauriHostOptions,
  type TauriCore,
  registerDevServerHost,
  registerTauriHost,
  serveConnection,
} from './app/index.ts';
export {
  HostOperationError,
  type HostOperationRequest,
  type InvokeOperation,
  invokeHostOperation,
} from './operation-rpc.ts';
