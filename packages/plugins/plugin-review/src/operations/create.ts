//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Filter, Obj, Query, Relation } from '@dxos/echo';
import { Attention } from '@dxos/react-ui-attention/types';
import { AnchoredTo, Thread } from '@dxos/types';

import { CommentCapabilities, CommentOperation } from '#types';

import { anchorFromRange } from '../anchor-range.ts';
import { commentsAgentConfig } from '../comments-agent-config.ts';
import { CommentNotPersistedError } from '../errors.ts';

const handler: Operation.WithHandler<typeof CommentOperation.Create> = CommentOperation.Create.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ name, anchor: anchorProp, range, subject, branch, text, sender }) {
      const _anchor = range ? yield* anchorFromRange(subject, range) : anchorProp;
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      const stateAtom = yield* Capability.get(CommentCapabilities.State);
      const subjectId = Obj.getURI(subject);

      // A new thread starts opted in (or not) per the user's `commentAgentMode` setting.
      const agent = yield* commentsAgentConfig();

      const thread = Thread.make({ name, agent });
      const anchor = Relation.make(AnchoredTo.AnchoredTo, {
        [Relation.Source]: thread,
        [Relation.Target]: subject,
        anchor: _anchor,
        branch,
      });

      // Before the draft is added: its input takes focus as it mounts, which a tab that is still hidden cannot.
      yield* Operation.invoke(LayoutOperation.UpdateCompanion, {
        subject: Attention.linkedSegment('comments'),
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
