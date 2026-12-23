//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Obj } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';

import { InvalidCommentRangeError, RangeAnchorSubjectError } from './errors.ts';

/**
 * The cursor anchor for a character range of a document's markdown, as the editor's comment action makes it. A rich
 * text document's range is of its markdown view, which an agent reads.
 */
export const anchorFromRange = Effect.fnUntraced(function* (subject: Obj.Unknown, range: { from: number; to: number }) {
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
