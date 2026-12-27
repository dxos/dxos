//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';

import { AssistantCapabilities, AssistantOperation } from '#types';

const handler: Operation.WithHandler<typeof AssistantOperation.SetCurrentChat> = AssistantOperation.SetCurrentChat.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ companionTo, chat }) {
      const companionToId = Obj.getURI(companionTo);

      if (chat) {
        const chatId = Obj.getURI(chat);
        yield* Capabilities.updateAtomValue(AssistantCapabilities.State, (current) => ({
          ...current,
          currentChat: { ...current.currentChat, [companionToId]: chatId },
        }));
      } else {
        // New thread: create a transient chat and cache it so the graph connector
        // can resolve it immediately via the cache fallback tier.
        const db = Obj.getDatabase(companionTo);
        if (db) {
          const { object: newChat } = yield* Operation.invoke(
            AssistantOperation.CreateChat,
            {},
            { spaceId: db.spaceId },
          );
          // As `EnsureCompanionChat` does for the first chat: without it a new thread has none of its subject's skills.
          yield* Operation.invoke(
            AssistantOperation.BindChatContext,
            { chat: newChat, subject: companionTo },
            { spaceId: db.spaceId },
          );
          yield* Capabilities.updateAtomValue(AssistantCapabilities.CompanionChatCache, (current) => ({
            ...current,
            [companionToId]: newChat,
          }));
        }
        yield* Capabilities.updateAtomValue(AssistantCapabilities.State, (current) => ({
          ...current,
          currentChat: { ...current.currentChat, [companionToId]: undefined },
        }));
      }
    }),
  ),
);

export default handler;
