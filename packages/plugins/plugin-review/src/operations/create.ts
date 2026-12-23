//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Filter, Obj, Query, Relation } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';
import { Attention } from '@dxos/react-ui-attention/types';
import { AnchoredTo, Thread } from '@dxos/types';

import { CommentCapabilities, CommentOperation } from '#types';

import { commentAgentConfig } from '../comment-agent-config.ts';
import { CommentNotPersistedError, InvalidCommentRangeError, RangeAnchorSubjectError } from '../errors.ts';

const handler: Operation.WithHandler<typeof CommentOperation.Create> = CommentOperation.Create.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ name, anchor: anchorProp, range, subject, branch, text, sender }) {
      const _anchor = range ? yield* anchorFromRange(subject, range) : anchorProp;
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      const stateAtom = yield* Capability.get(CommentCapabilities.State);
      const subjectId = Obj.getURI(subject);

      // A new thread starts opted in (or not) per the user's `commentAgentMode` setting.
      const agent = yield* commentAgentConfig();

      const thread = Thread.make({ name, agent });
      const anchor = Relation.make(AnchoredTo.AnchoredTo, {
        [Relation.Source]: thread,
        [Relation.Target]: subject,
        anchor: _anchor,
        branch,
      });

      const state = registry.get(stateAtom);
      const existingDrafts = state.drafts[subjectId];
      registry.set(stateAtom, {
        ...state,
        drafts: {
          ...state.drafts,
          [subjectId]: existingDrafts ? [...existingDrafts, anchor] : [anchor],
        },
      });

      yield* Operation.invoke(CommentOperation.Select, { current: Obj.getURI(thread) });
      yield* Operation.invoke(LayoutOperation.UpdateCompanion, {
        subject: Attention.linkedSegment('comments'),
      });
      if (text === undefined) {
        return { threadId: thread.id, anchorId: anchor.id };
      }

      yield* Operation.invoke(CommentOperation.AddMessage, { subject, anchor, sender: sender ?? {}, text });
      // Submitting persists a new relation in place of the draft, so the id a caller can act on is
      // the one now in the database.
      const db = Obj.getDatabase(subject);
      const persisted = db
        ? (yield* Effect.promise(() =>
            db.query(Query.select(Filter.id(subject.id)).targetOf(AnchoredTo.AnchoredTo)).run(),
          )).find((candidate: AnchoredTo.AnchoredTo) => {
            try {
              return Relation.getSource(candidate).id === thread.id;
            } catch {
              return false;
            }
          })
        : undefined;
      if (!persisted) {
        return yield* Effect.fail(new CommentNotPersistedError());
      }
      return { threadId: thread.id, anchorId: persisted.id };
    }),
  ),
);

export default handler;

/**
 * The cursor anchor for a character range of a document's markdown, as the editor's comment action makes it. A rich
 * text document's range is of its markdown view, which an agent reads.
 */
const anchorFromRange = Effect.fnUntraced(function* (subject: Obj.Unknown, range: { from: number; to: number }) {
  if (!Obj.instanceOf(Markdown.Document, subject)) {
    return yield* Effect.fail(new RangeAnchorSubjectError());
  }
  const content = yield* Effect.promise(() => subject.content.load());
  const accessor = Doc.createAccessor(content, ['content']);
  if (Markdown.getFormat(subject) === 'richtext') {
    const anchor = MarkdownContent.richRangeToAnchor(content, range);
    return anchor ?? (yield* Effect.fail(new InvalidCommentRangeError()));
  }

  const { from, to } = range;
  const length = content.content.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to > length) {
    return yield* Effect.fail(new InvalidCommentRangeError());
  }
  return toCursorRange(accessor, from, to);
});
