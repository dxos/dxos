//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import { Database, Feed, Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { Channel, Message } from '@dxos/types';

import { ChannelBackend, ThreadCapabilities } from '#types';

const withFeed = (
  channel: Channel.Channel,
  run: (feed: Feed.Feed, db: Database.Database) => Effect.Effect<void, never, Database.Service>,
) =>
  Effect.gen(function* () {
    const db = Obj.getDatabase(channel);
    invariant(db, 'Database not found');
    invariant(channel.backend.kind === Channel.FeedBackendKind, 'Channel is not feed-backed');
    // Loaded rather than read off `getFeed`: a channel loaded in this invocation (a headless host, an operation
    // given the channel by reference) has not resolved its config ref yet, so its target is still undefined.
    const feed = yield* Database.load(channel.backend.config);
    invariant(Obj.instanceOf(Feed.Feed, feed), 'Channel is not feed-backed');
    yield* run(feed, db).pipe(Effect.provide(Database.layer(db)));
  });

/**
 * Default local ECHO-feed-backed channel provider. Stores messages in a `Feed`
 * (`makeConfig` → `Feed.make()`), reads them via a reactive database query, and
 * writes via `Feed.append`. This is the backend `Channel.make()` defaults to.
 */
export const feedChannelBackend: ThreadCapabilities.ChannelBackendProvider = {
  kind: Channel.FeedBackendKind,
  label: 'Feed',
  icon: 'ph--rows--regular',
  createFields: Schema.Struct({}),
  makeConfig: () => Feed.make(),
  subscribe: (channel, onMessages) => {
    let unsubscribe: (() => void) | undefined;
    // Waits for the feed: a client that has just joined the space may show the channel before its feed has loaded.
    const fiber = Effect.runFork(
      withFeed(channel, (feed, db) =>
        Effect.sync(() => {
          unsubscribe = ChannelBackend.subscribeFeed(db, feed, onMessages);
        }),
      ).pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            if (!Cause.hasInterruptsOnly(cause)) {
              log.warn('channel feed did not load', { channel: channel.id, error: Cause.squash(cause) });
              onMessages([]);
            }
          }),
        ),
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
      unsubscribe?.();
    };
  },
  send: (channel, message) => withFeed(channel, (feed) => Feed.append(feed, [message])),
  updateMessage: (_channel, message, text) => Effect.sync(() => Message.setText(message, text)),
  deleteMessage: (channel, message) => withFeed(channel, (feed) => Feed.remove(feed, [message])),
  replies: true,
  reactions: true,
  readOnly: (channel) => Obj.getMeta(channel).keys.length > 0,
};

/** Contributes the default feed-backed channel provider. */
export const ChannelBackendFeed = Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(ThreadCapabilities.ChannelBackend, feedChannelBackend);
  }),
);

export default ChannelBackendFeed;
