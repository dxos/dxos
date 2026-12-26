//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as Agent from '@dxos/compute/Agent';
import * as Workspace from '@dxos/compute/Workspace';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';

import { DevServerMachine } from '#shell';

/** The dev server's machine at the folder `session` works in on `device`; at its own root when it names none. */
export const machineFor = Effect.fnUntraced(function* (session: Agent.Session, device: string | undefined) {
  const path = yield* Workspace.resolveHostPath(session, device);
  return yield* path === undefined ? DevServerMachine.get : DevServerMachine.at(path);
});

/** {@link machineFor} the calling session; the dev server's own root for a call outside any session. */
export const workspaceMachine = Effect.gen(function* () {
  const session = yield* Effect.option(Agent.currentSession);
  if (Option.isNone(session)) {
    return yield* DevServerMachine.get;
  }
  const client = yield* Capability.getOption(ClientCapabilities.Client);
  const device = Option.map(client, (client) => toPublicKey(client.halo.device?.deviceKey)?.toHex());
  return yield* machineFor(session.value, Option.getOrUndefined(device));
});
