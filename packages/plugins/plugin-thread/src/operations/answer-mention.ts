//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Semaphore from 'effect/Semaphore';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';
import { Database, EID, Feed, Filter, Obj, Query } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as AgentIdentity from '@dxos/plugin-review/AgentIdentity';
import { Channel, Message, Thread } from '@dxos/types';
import { findMentions, findObjectLinks, replaceObjectLinks } from '@dxos/ui-editor/mentions';
import { isNonNullable } from '@dxos/util';

import { ThreadOperation } from '#types';

import { TURN_TIMEOUT, isPending, isPlaceholder, makePending, setStatus, settle } from '../pending.ts';
import { getMembers } from './members.ts';

/** How often a message that waits for the agent looks whether it is free. */
const POLL_INTERVAL = Duration.seconds(1);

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

      const pending = makePending(identity);
      yield* Feed.append(feed, [pending]).pipe(Effect.provide(Database.layer(db)));

      let status: string | undefined;
      const reply = yield* runner
        .run({
          chat,
          feed,
          message,
          messages: messages
            .slice(0, index + 1)
            .filter((message) => !isPlaceholder(message))
            .slice(-MAX_MESSAGES)
            .map(toChatMessage),
          repliedTo: original && toChatMessage(original),
          objects: [context, ...linked].filter(isNonNullable),
          onStatus: (next) => {
            status = next;
          },
        })
        .pipe(
          // Held until a turn that timed out has been stopped and cleaned up after, however long that takes.
          lockFor(feed).withPermits(1),
          (run) => Effect.andThen(awaitTurn(db, feed, pending), run),
          (run) =>
            Effect.raceFirst(
              run,
              followPending(db, pending, () => status),
            ),
          // From when it was made, as those who wait for it reckon.
          Effect.timeout(Math.max(0, Date.parse(pending.created) + Duration.toMillis(TURN_TIMEOUT) - Date.now())),
          Effect.catchCause((cause) =>
            Effect.sync(() => {
              log.warn('chat agent failed', { chatId: chat.id, cause });
              return undefined;
            }),
          ),
        );
      settle(pending, reply);
    }),
  ),
);

export default handler;

/** One per feed: turns in this app exclude each other by it, and those on other devices only by {@link awaitTurn}. */
const locks = new Map<string, Semaphore.Semaphore>();

const lockFor = (feed: Feed.Feed): Semaphore.Semaphore => {
  const lock = locks.get(feed.id) ?? Semaphore.makeUnsafe(1);
  locks.set(feed.id, lock);
  return lock;
};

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

/**
 * Waits until the turns asked for before `pending` have ended. Two at once would share the agent's queue on the feed,
 * where one that starts on another device discards what it finds waiting.
 */
const awaitTurn = Effect.fnUntraced(function* (db: Database.Database, feed: Feed.Feed, pending: Message.Message) {
  while (true) {
    const messages = Thread.sortMessages(yield* Effect.promise(() => db.query(Thread.messagesQuery(feed)).run()));
    const oldest = Date.now() - Duration.toMillis(TURN_TIMEOUT);
    const earlier = messages.slice(
      0,
      messages.findIndex(({ id }) => id === pending.id),
    );
    if (!earlier.some((message) => isPending(message) && Date.parse(message.created) > oldest)) {
      return;
    }
    yield* Effect.sleep(POLL_INTERVAL);
  }
});

/**
 * Keeps a pending message showing the agent's latest step, and ends when the message was stopped. At intervals, as each
 * change is stored and synced.
 */
const followPending = Effect.fnUntraced(function* (
  db: Database.Database,
  pending: Message.Message,
  getStatus: () => string | undefined,
) {
  const query = Query.select(Filter.id(pending.id)).from(db, { includeFeeds: true });
  while (isPending(pending)) {
    const status = getStatus();
    if (status) {
      setStatus(pending, status);
    }
    yield* Effect.sleep(POLL_INTERVAL);
    // Brings in what other devices wrote to the message, which nothing else reads while the chat is closed.
    yield* Effect.promise(() => db.query(query).run());
  }
  return undefined;
});

/** What a link names, or undefined when it is gone or its address is not valid. */
const loadObject = (db: Database.Database, uri: string): Effect.Effect<Obj.Unknown | undefined> => {
  const eid = EID.tryParse(uri);
  return eid
    ? Effect.tryPromise(() => db.makeRef<Obj.Unknown>(eid).load()).pipe(Effect.orElseSucceed(() => undefined))
    : Effect.succeed(undefined);
};
