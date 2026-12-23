//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Obj, Relation } from '@dxos/echo';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Attention } from '@dxos/react-ui-attention/types';
import { AnchoredTo, Message, Thread } from '@dxos/types';

import { AgentIdentity, CommentOperation } from '#types';

import { anchorFromRange } from '../anchor-range.ts';
import { CommentNotPersistedError, SuggestionSubjectError } from '../errors.ts';

const handler: Operation.WithHandler<typeof CommentOperation.Suggest> = CommentOperation.Suggest.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject, range, text, explanation }) {
      if (!Obj.instanceOf(Markdown.Document, subject) || Markdown.getFormat(subject) === 'richtext') {
        return yield* Effect.fail(new SuggestionSubjectError());
      }
      const db = Obj.getDatabase(subject);
      if (!db) {
        return yield* Effect.fail(new CommentNotPersistedError());
      }

      const anchor = yield* anchorFromRange(subject, range);
      const content = yield* Effect.promise(() => subject.content.load());
      const before = content.content.slice(range.from, range.to);

      // The suggestion is the assistant's, so it carries the identity the comment agent replies under.
      const [identity] = yield* Capability.getAll(AgentIdentity.AgentIdentity);
      const message = Obj.make(Message.Message, {
        created: new Date().toISOString(),
        sender: { role: 'assistant', name: identity?.name, identityDid: identity?.identityDid },
        blocks: [
          { _tag: 'change', before, after: text },
          ...(explanation ? [{ _tag: 'text' as const, text: explanation }] : []),
        ],
      });

      // No agent config: a reply follows the current setting, and reading it needs the app's settings.
      const thread = Thread.make({ name: 'Suggestion', status: 'active' });
      const relation = Relation.make(AnchoredTo.AnchoredTo, {
        [Relation.Source]: thread,
        [Relation.Target]: subject,
        anchor,
      });
      db.add(thread);
      db.add(relation);
      // A feed accepts items only once its thread is in the database; a thread left without its message is removed,
      // so a retry does not leave an empty one behind.
      yield* Effect.gen(function* () {
        const feed = yield* Effect.promise(() => thread.feed.load());
        yield* Feed.append(feed, [message]).pipe(Effect.provide(Database.layer(db)));
      }).pipe(
        Effect.onError(() =>
          Effect.sync(() => {
            db.remove(relation);
            db.remove(thread);
          }),
        ),
      );

      // Revealing the thread needs a host with a companion (not an agent's CLI), so it cannot fail the suggestion.
      yield* Operation.schedule(CommentOperation.Select, { current: Obj.getURI(thread) });
      yield* Operation.schedule(LayoutOperation.UpdateCompanion, { subject: Attention.linkedSegment('comments') });
      return { threadId: thread.id, anchorId: relation.id };
    }),
  ),
);

export default handler;
