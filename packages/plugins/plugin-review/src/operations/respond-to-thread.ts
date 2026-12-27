//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ObservabilityOperation from '@dxos/plugin-observability/ObservabilityOperation';
import { Thread } from '@dxos/types';

import { AgentIdentity, CommentOperation } from '#types';

import { type AnchorSnapshot, restoreAnchor, snapshotAnchor } from '../anchor-preservation.ts';

const handler: Operation.WithHandler<typeof CommentOperation.RespondToThread> = CommentOperation.RespondToThread.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ thread: threadRef, subject: subjectRef, messageId }) {
      const [runner] = yield* Capability.getAll(AppCapabilities.CommentsAgentRunner);
      if (!runner) {
        return;
      }
      const thread = yield* Database.load(threadRef);
      const subject = yield* Database.load(subjectRef);
      const db = Obj.getDatabase(thread);
      const messages = yield* Effect.promise(() => Thread.loadMessages(thread));
      const message = messages.find(({ id }) => id === messageId);
      if (!db || !message) {
        log.warn('comment-thread agent: triggering message not found', { threadId: thread.id, messageId });
        return;
      }

      // A pending reply in the agent's name shows the turn has started; the real reply takes its place.
      const [identity] = yield* Capability.getAll(AgentIdentity.AgentIdentity);
      const feed = yield* Effect.promise(() => thread.feed.load());
      const pending = PendingReply.make({ name: identity?.name, identityDid: identity?.identityDid });
      yield* Feed.append(feed, [pending]).pipe(Effect.provide(Database.layer(db)));

      let snapshot: AnchorSnapshot | undefined;
      yield* PendingReply.run({
        db,
        feed,
        pending,
        turn: (onStatus) =>
          Effect.gen(function* () {
            // Only once the turn has come, as the ones before it may edit the text too.
            snapshot = yield* Effect.promise(() => snapshotAnchor(thread, subject));
            return yield* runner.run({ thread, subject, message, onStatus });
          }),
      }).pipe(
        Effect.andThen((reply) =>
          Effect.promise(async () => {
            if (reply) {
              PendingReply.settle(pending, reply);
            } else if (PendingReply.isPending(pending)) {
              await db.removeFeedItemsByIds(feed, [pending.id]);
            }
          }),
        ),
        // The user's message is already in the thread; a failed turn says so in place of the pending reply.
        Effect.catchCause((cause) =>
          Effect.gen(function* () {
            log.warn('comment-thread agent failed', { threadId: thread.id, cause });
            PendingReply.settle(pending, undefined);
            yield* Operation.schedule(ObservabilityOperation.SendEvent, {
              name: 'comments.agent.failed',
              properties: {
                spaceId: db.spaceId,
                threadId: thread.id,
              },
            });
          }),
        ),
      );
      // Also after a turn that was stopped or failed, which may have edited the text before it ended.
      if (snapshot) {
        restoreAnchor(snapshot);
      }
    }),
  ),
);

export default handler;
