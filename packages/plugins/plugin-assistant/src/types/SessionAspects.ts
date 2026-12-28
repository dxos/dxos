//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';

import type * as Agent from '@dxos/compute/Agent';

/** The {@link Service} functions. */
export type ServiceApi = {
  /** Gives `session` what it takes over from `source`, the chat it is made from. */
  readonly inherit: (session: Agent.Session, source: Agent.Session) => void;
};

/** The aspects of a chat that plugins contribute, for an operation that makes a chat from another. */
export class Service extends Context.Service<Service, ServiceApi>()('@dxos/plugin-assistant/SessionAspects/Service') {}
