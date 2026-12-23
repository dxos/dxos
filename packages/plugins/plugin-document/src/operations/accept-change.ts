//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import * as Effect from 'effect/Effect';

import * as CollaborationOperation from '@dxos/app-toolkit/CollaborationOperation';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { type DecodedAutomergePrimaryValue, getObjectOnBranch, getRangeFromCursor } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { Text } from '@dxos/schema';
import { cherryPickHunk } from '@dxos/ui-editor/hunks';

import { Markdown, MarkdownContent } from '#types';

/** Narrow a decoded automerge value to a keyed record so string fields can be read without a cast. */
const isRecord = (value: unknown): value is { readonly [key: string]: DecodedAutomergePrimaryValue } =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Accept an individual change at an anchored region. From `branch`: a partial cherry-pick into the
 * current branch, without merging the whole branch — recomputes the LATEST diff between the current
 * (bound) content and the compare branch, finds the hunk overlapping the anchor, and splices the
 * compare branch's current text in. No-op if the anchor no longer maps to a changed hunk. Without a
 * branch: replaces the anchored text with `change.after`, no-op if it no longer reads `change.before`.
 */
const handler: Operation.WithHandler<typeof CollaborationOperation.AcceptChange> =
  CollaborationOperation.AcceptChange.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ subject, anchor, branch, change }) {
        if (Obj.instanceOf(Markdown.Document, subject)) {
          MarkdownContent.assertMarkdown(subject, 'accept a change in');
        }
        // The editable Text (a document's content child, or a bare Text subject).
        const content = Obj.instanceOf(Markdown.Document, subject)
          ? yield* Effect.promise(() => subject.content.load())
          : Obj.instanceOf(Text.Text, subject)
            ? subject
            : undefined;
        if (!content) {
          return {};
        }

        const accessor = Doc.createAccessor(content, ['content']);
        const range = getRangeFromCursor(accessor, anchor);
        if (!range) {
          return {};
        }

        if (!branch) {
          // A suggestion is applied only to the text it was made against. A range that ended the text ends at the
          // live end, so text typed after it since is not part of what it replaces.
          const end = anchor.endsWith(':end') ? range.start + (change?.before.length ?? 0) : range.end;
          const before = content.content.slice(range.start, end);
          if (!change || before !== change.before) {
            return {};
          }
          const insert = change.after;
          accessor.handle.change((doc) => {
            A.splice(doc, accessor.path.slice(), range.start, end - range.start, insert);
          });
          return { undo: { from: range.start, del: insert.length, insert: before } };
        }

        // Pull the LATEST compare-branch text and recompute the diff (not a stored snapshot). Widen to
        // `unknown` so the record guard narrows cleanly (the decoded union member types lack `content`).
        const data: unknown = yield* Effect.promise(() => getObjectOnBranch(content, branch));
        const compareText = isRecord(data) && typeof data.content === 'string' ? data.content : '';

        // Find the hunk overlapping the anchored range and cherry-pick the compare branch's version.
        const splice = cherryPickHunk(content.content, compareText, range);
        if (!splice) {
          return {};
        }

        // Capture the base text before the splice so the accept can be undone (RestoreText).
        const replaced = content.content.slice(splice.from, splice.from + splice.del);
        accessor.handle.change((doc) => {
          A.splice(doc, accessor.path.slice(), splice.from, splice.del, splice.insert);
        });
        return { undo: { from: splice.from, del: splice.insert.length, insert: replaced } };
      }),
    ),
  );

export default handler;
