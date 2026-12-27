//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { EdgeServices } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import { Database } from '@dxos/echo';

import * as AgentSession from '../AgentSession.ts';

const { HostContext } = EdgeServices;

/** How the call's session is reached, from the call's roots. */
const sessionOptions = Effect.gen(function* () {
  const database = yield* Effect.context<Database.Service>();
  const session = yield* HostContext.AgentService;
  const { spaceId } = yield* HostContext.Space;
  const refresh = yield* Effect.serviceOption(HostContext.WorkingSetRefresh);
  const processes = yield* Effect.serviceOption(HostContext.ProcessManagerHost);
  return {
    session,
    processes: Option.getOrUndefined(processes),
    spaceId,
    database,
    refreshWorkingSet: Option.getOrUndefined(refresh)?.refresh,
  } satisfies AgentSession.Options;
});

/**
 * `Agent.Service` from the agent session EDGE serves for the call: the bundle runs no process, so the session is its
 * only `Agent.Service` (EDGE spec `org.dxos.edge.agent-service-bridge`). Pruned when the call carries no session.
 */
export const agent = Service.provide(Agent.Service, {
  lifecycle: 'application',
  requires: [Database.Service, HostContext.AgentService, HostContext.Space],
  make: () => Layer.effect(Agent.Service, Effect.map(sessionOptions, AgentSession.make)),
});

/**
 * `Process.ManagerService` for a call that carries a session, in place of the plain host adapter: its `current` names
 * that session, which `Agent.currentSession` and the functions beside it read. `pid` is the invocation's.
 */
export const processManager = (pid: string) =>
  Service.provide(Process.ManagerService, {
    lifecycle: 'application',
    requires: [Database.Service, HostContext.AgentService, HostContext.Space],
    make: () =>
      Layer.effect(
        Process.ManagerService,
        Effect.map(sessionOptions, (options) => AgentSession.makeProcessManager({ ...options, pid })),
      ),
  });
