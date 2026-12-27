//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
import * as Operation from '@dxos/compute/Operation';
import { Database, EID, Feed, Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as AgentIdentity from '@dxos/plugin-review/AgentIdentity';
import { Channel, Message, Thread } from '@dxos/types';
import { findMentions, findObjectLinks, replaceObjectLinks } from '@dxos/ui-editor/mentions';
import { isNonNullable } from '@dxos/util';

import { ThreadOperation } from '#types';

import { getMembers } from './members.ts';

/** How much of the chat the agent reads. */
const MAX_MESSAGES = 20;

const handler: Operation.WithHandler<typeof ThreadOperation.AnswerMention> = ThreadOperation.AnswerMention.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ chat: chatRef, message: messageId, context: contextRef }) {
      const [runner] = yield* Capability.getAll(AppCapabilities.ChatAgentRunner);
      if (!runner) {
        return;
      }
      const chat = yield* Database.load(chatRef);
      const db = Obj.getDatabase(chat);
      const feed = yield* loadFeed(chat);
      if (!db || !feed) {
        return;
      }

      const stored = yield* Effect.promise(() => db.query(Thread.messagesQuery(feed)).run());
      const messages = Thread.sortMessages(stored).filter((message) => Message.extractText(message).trim().length > 0);
      const index = messages.findIndex(({ id }) => id === messageId);
      const message = messages[index];
      if (!message || message.sender.role === 'assistant') {
        return;
      }

      const [identity = AgentIdentity.DEFAULT_AGENT_IDENTITY] = yield* Capability.getAll(AgentIdentity.AgentIdentity);
      const client = yield* Capability.get(ClientCapabilities.Client);
      const space = client.spaces.get(db.spaceId);
      const members = space ? getMembers(space) : [];
      const text = Message.extractText(message);
      // Beside the members' names, so that `@Kai Jones` is not taken for the agent.
      const names = [identity.name, ...members.flatMap(({ name }) => (name ? [name] : []))];
      if (
        !findMentions(
          replaceObjectLinks(text, () => ' '),
          names,
        ).includes(identity.name)
      ) {
        return;
      }

      const toChatMessage = (message: Message.Message): AppCapabilities.ChatAgentMessage => ({
        author: members.find(({ did }) => did === message.sender.identityDid)?.name ?? message.sender.name,
        text: Message.extractText(message),
      });
      const original = messages.find(({ id }) => id === message.parentMessage);
      const context = contextRef && (yield* Database.load(contextRef));
      const linked = yield* Effect.forEach(findObjectLinks(text), (uri) => loadObject(db, uri));

      const pending = PendingReply.make(identity);
      yield* Feed.append(feed, [pending]).pipe(Effect.provide(Database.layer(db)));

      const reply = yield* PendingReply.run({
        db,
        feed,
        pending,
        turn: (onStatus) =>
          runner.run({
            chat,
            feed,
            message,
            messages: messages
              .slice(0, index + 1)
              .filter((message) => !PendingReply.isPlaceholder(message))
              .slice(-MAX_MESSAGES)
              .map(toChatMessage),
            repliedTo: original && toChatMessage(original),
            objects: [context, ...linked].filter(isNonNullable),
            onStatus,
          }),
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            log.warn('chat agent failed', { chatId: chat.id, cause });
            return undefined;
          }),
        ),
      );
      PendingReply.settle(pending, reply);
    }),
  ),
);

export default handler;

/** The feed that holds a chat's messages; a channel with another backend, or synced from elsewhere, has none to write. */
const loadFeed = Effect.fnUntraced(function* (chat: Obj.Unknown) {
  if (Obj.instanceOf(Thread.Thread, chat)) {
    return yield* Database.load(chat.feed);
  }
  if (!Channel.instanceOf(chat) || Obj.getMeta(chat).keys.length > 0) {
    return undefined;
  }
  const config = yield* Database.load(chat.backend.config);
  return chat.backend.kind === Channel.FeedBackendKind && Obj.instanceOf(Feed.Feed, config) ? config : undefined;
});

/** What a link names, or undefined when it is gone or its address is not valid. */
const loadObject = (db: Database.Database, uri: string): Effect.Effect<Obj.Unknown | undefined> => {
  const eid = EID.tryParse(uri);
  return eid
    ? Effect.tryPromise(() => db.makeRef<Obj.Unknown>(eid).load()).pipe(Effect.orElseSucceed(() => undefined))
    : Effect.succeed(undefined);
};
