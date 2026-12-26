//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Obj } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';
import { Text } from '@dxos/schema';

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
  if (Markdown.getFormat(subject) === 'richtext') {
    const anchor = MarkdownContent.richRangeToAnchor(content, range);
    return anchor ?? (yield* Effect.fail(new InvalidCommentRangeError()));
  }

  return yield* markdownAnchor(content, range);
});

/**
 * The cursor anchor for a character range of loaded markdown content, read in the same synchronous step as any text
 * the caller slices from it, so a concurrent edit cannot fall between the two.
 */
export const markdownAnchor = (content: Text.Text, range: { from: number; to: number }) => {
  const { from, to } = range;
  const length = content.content.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to > length) {
    return Effect.fail(new InvalidCommentRangeError());
  }
  return Effect.succeed(toCursorRange(Doc.createAccessor(content, ['content']), from, to));
};
