//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import * as CallsWire from '@dxos/plugin-calls/CallsWire';

//
// Capability Module
//
// On EDGE calls-service holds RealtimeKit's key and answers as plain data; this module turns it into the
// `CallsService` the meeting participant requires, with the agent WebSocket opened in the process's own isolate.
//

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.HostServiceAdapter, {
      host: CallsWire.KEY,
      service: CallsService.Contract.key,
      make: (wire) => CallsWire.make(wire),
    }),
  ),
);
