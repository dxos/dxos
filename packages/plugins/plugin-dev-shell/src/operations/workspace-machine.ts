//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Agent from '@dxos/compute/Agent';
import { Identity } from '@dxos/halo';
import * as Workspace from '@dxos/plugin-coding/Workspace';

import { DevServerMachine } from '#shell';

/** The dev server's machine at the folder `session` works in on `device`; at its own root when it names none. */
export const machineFor = Effect.fnUntraced(function* (session: Agent.Session, device: string | undefined) {
  const path = yield* Workspace.resolveHostPath(session, device);
  return yield* path === undefined ? DevServerMachine.get : DevServerMachine.at(path);
});

/**
 * {@link machineFor} the calling session; the dev server's own root for a call outside any session. Fails when the
 * session a call names cannot be read, since its folder is then unknown.
 */
export const workspaceMachine = Effect.gen(function* () {
  const session = yield* Agent.findCurrentSession;
  if (Option.isNone(session)) {
    return yield* DevServerMachine.get;
  }
  const device = (yield* Identity.getDevicesSnapshot).find(({ current }) => current);
  return yield* machineFor(session.value, device?.key);
});
