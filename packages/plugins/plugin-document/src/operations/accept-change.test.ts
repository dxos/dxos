//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as CollaborationOperation from '@dxos/app-toolkit/CollaborationOperation';
import { WithProperties } from '@dxos/app-toolkit/testing';
import { SpaceProperties } from '@dxos/client-protocol';
import * as Operation from '@dxos/compute/Operation';
import { Collection, Database, Feed, Ref } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { getObjectOnBranch } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { TestHelpers } from '@dxos/effect/testing';
import { invariant } from '@dxos/invariant';
import { Text } from '@dxos/schema';
import { HasSubject } from '@dxos/types';

import { MarkdownOperationHandlerSet } from '#operations';
import { Markdown, MarkdownOperation } from '#types';

const TestLayer = AssistantTestLayer({
  aiServicePreset: 'edge-remote',
  operationHandlers: MarkdownOperationHandlerSet.handlers,
  types: [SpaceProperties, Collection.Collection, Markdown.Document, Text.Text, HasSubject.HasSubject, Feed.Feed],
});

describe('accept-change operation', () => {
  it.effect(
    'cherry-picks a single hunk from a branch into the base',
    Effect.fnUntraced(
      function* (_) {
        const doc = Markdown.make({ name: 'Doc', content: 'alpha\nbravo\ncharlie\n' });
        yield* Database.add(doc);
        const rootText = yield* Database.load(doc.content);

        // Branch off, then edit only the middle line on the branch; main stays untouched.
        const { branchId } = yield* Operation.invoke(MarkdownOperation.CreateBranch, {
          doc: Ref.make(doc),
          name: 'draft',
        });
        yield* Operation.invoke(MarkdownOperation.Update, {
          doc: Ref.make(doc),
          edits: [{ oldString: 'bravo', newString: 'BRAVO' }],
          branchId,
        });
        const branchData = (yield* Effect.promise(() => getObjectOnBranch(rootText, branchId))) as {
          content?: string;
        };
        expect(branchData.content).toBe('alpha\nBRAVO\ncharlie\n');
        expect(rootText.content).toBe('alpha\nbravo\ncharlie\n');

        // Anchor covering the 'bravo' region on the base (core branch name === branchId).
        const accessor = Doc.createAccessor(rootText, ['content']);
        const anchor = toCursorRange(accessor, 6, 11);
        const { undo } = yield* Operation.invoke(CollaborationOperation.AcceptChange, {
          subject: doc,
          anchor,
          branch: branchId,
        });

        // The changed hunk lands on the base; the surrounding lines are unchanged.
        expect(rootText.content).toBe('alpha\nBRAVO\ncharlie\n');

        // Undo the accept via the returned splice (RestoreText): the base reverts.
        invariant(undo);
        yield* Operation.invoke(CollaborationOperation.RestoreText, {
          subject: doc,
          from: undo.from,
          del: undo.del,
          insert: undo.insert,
        });
        expect(rootText.content).toBe('alpha\nbravo\ncharlie\n');
      },
      WithProperties,
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'applies a suggested change in place, only to the text it was made against',
    Effect.fnUntraced(
      function* (_) {
        const doc = Markdown.make({ name: 'Doc', content: 'Alice flies to Paris.\n' });
        yield* Database.add(doc);
        const text = yield* Database.load(doc.content);
        const anchor = toCursorRange(Doc.createAccessor(text, ['content']), 15, 20);

        // A suggestion made against other text is not applied.
        const stale = yield* Operation.invoke(CollaborationOperation.AcceptChange, {
          subject: doc,
          anchor,
          change: { _tag: 'change', before: 'Berlin', after: 'Rome' },
        });
        expect(stale.undo).toBeUndefined();
        expect(text.content).toBe('Alice flies to Paris.\n');

        const { undo } = yield* Operation.invoke(CollaborationOperation.AcceptChange, {
          subject: doc,
          anchor,
          change: { _tag: 'change', before: 'Paris', after: 'Rome' },
        });
        expect(text.content).toBe('Alice flies to Rome.\n');

        invariant(undo);
        yield* Operation.invoke(CollaborationOperation.RestoreText, { subject: doc, ...undo });
        expect(text.content).toBe('Alice flies to Paris.\n');
      },
      WithProperties,
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'applies a suggestion that ended the text after more text is typed',
    Effect.fnUntraced(
      function* (_) {
        const doc = Markdown.make({ name: 'Doc', content: 'Alice flies to Paris' });
        yield* Database.add(doc);
        const text = yield* Database.load(doc.content);
        const accessor = Doc.createAccessor(text, ['content']);
        const anchor = toCursorRange(accessor, 15, 20);
        accessor.handle.change((content) => {
          A.splice(content, accessor.path.slice(), 20, 0, ' today.');
        });

        yield* Operation.invoke(CollaborationOperation.AcceptChange, {
          subject: doc,
          anchor,
          change: { _tag: 'change', before: 'Paris', after: 'Rome' },
        });
        expect(text.content).toBe('Alice flies to Rome today.');
      },
      WithProperties,
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
