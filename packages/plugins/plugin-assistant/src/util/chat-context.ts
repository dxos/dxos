//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { AiContext } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import { Database, Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';

import { AssistantCapabilities } from '#types';

/**
 * Applies every `AssistantCapabilities.SubjectContext` contribution that accepts `subject` to `chat`. Idempotent, so it
 * backfills whatever the providers contribute now but did not when the chat was made.
 */
export const bindChatContext = Effect.fnUntraced(function* ({
  chat,
  subject,
}: {
  chat: Agent.Session;
  subject: Obj.Unknown;
}) {
  const db = Obj.getDatabase(subject);
  invariant(db, 'Subject is not in a database.');

  const providers = (yield* Capability.getAll(AssistantCapabilities.SubjectContext)).filter(
    ({ appliesTo }) => appliesTo?.(subject) ?? true,
  );
  if (providers.length === 0) {
    return;
  }

  // Optional: EDGE hosts contribute no atom registry, and the binder then makes its own.
  const registry = Option.getOrUndefined(yield* Capability.getOption(Capabilities.AtomRegistry));
  yield* Effect.gen(function* () {
    const contributions = yield* Effect.all(providers.map(({ getBindings }) => getBindings({ subject, chat })));

    // A backfill, not a sync: a chat created with its own instructions keeps them.
    const instructions = contributions.find(({ instructions }) => instructions)?.instructions;
    if (instructions && !chat.instructions) {
      Obj.update(chat, (chat) => {
        chat.instructions = instructions;
      });
    }

    // One merged bind: refs are a set union, and `bind` drops those already in the conversation.
    const skills = contributions.flatMap(({ skills }) => skills ?? []);
    const objects = contributions.flatMap(({ objects }) => objects ?? []);
    if (skills.length === 0 && objects.length === 0) {
      return;
    }

    const feed = yield* Database.load(chat.feed);
    const runtime = yield* Effect.context<Database.Service>();
    const binder = new AiContext.Binder({ feed, runtime, registry });
    yield* Effect.promise(() => binder.use((binder: AiContext.Binder) => binder.bind({ skills, objects })));
  }).pipe(Effect.provide(Database.layer(db)));
});
