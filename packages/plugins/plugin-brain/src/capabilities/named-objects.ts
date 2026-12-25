//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import { Database, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Profile, listContacts } from '@dxos/pipeline-conversation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ThreadCapabilities from '@dxos/plugin-thread/ThreadCapabilities';

import { namedObjects } from '../named-objects.ts';
import { subscribeFacts } from '../space-facts.ts';

/** Links the names in a chat's messages to the contacts that the facts read from the chat are about. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    return Capability.contribute(ThreadCapabilities.NamedObjects, {
      subscribe: (chat, onObjects) => {
        const db = Obj.getDatabase(chat);
        if (!db) {
          return () => {};
        }
        // Counts the reads, so that one overtaken by a later one is dropped.
        let latest = 0;
        const unsubscribe = subscribeFacts(
          client,
          { spaceId: db.spaceId, conversation: Profile.uriOf(chat) },
          (facts) => {
            const read = ++latest;
            EffectEx.runDetached(
              listContacts().pipe(
                Effect.provide(Database.layer(db)),
                Effect.map((contacts) => {
                  if (read === latest) {
                    onObjects(namedObjects(facts, contacts));
                  }
                }),
              ),
            );
          },
        );
        return () => {
          latest = -1;
          unsubscribe();
        };
      },
    });
  }),
);
