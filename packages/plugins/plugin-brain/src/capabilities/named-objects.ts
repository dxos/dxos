//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ThreadCapabilities from '@dxos/plugin-thread/ThreadCapabilities';

import { subscribeNamedObjects } from '../named-objects.ts';

/** Links the names in a chat's messages to the contacts that the facts read from the chat are about. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    return Capability.contribute(ThreadCapabilities.NamedObjects, {
      subscribe: (chat, onObjects) => subscribeNamedObjects(client, chat, onObjects),
    });
  }),
);
