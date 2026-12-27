//
// Copyright 2026 DXOS.org
//

import { Obj, Text as TextOps } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import {
  fromMarkdown,
  mergeMarkdown,
  readDoc,
  toMarkdown,
  updateDoc,
  viewRangeToCursorRange,
} from '@dxos/react-ui-document/model';
import { Text } from '@dxos/schema';

import * as Markdown from './Markdown.ts';

/** An action that cannot be applied to a document in its format. */
export class FormatError extends Error {
  constructor(document: Markdown.Document, action: string) {
    super(`Cannot ${action} a document stored as ${String(document.format ?? 'markdown')}.`);
    this.name = 'FormatError';
  }
}

/** Throws unless this build can write the document: a format from a newer build is read-only. */
export const assertWritable = (document: Markdown.Document, action = 'edit'): void => {
  if (Markdown.getFormat(document) === 'unknown') {
    throw new FormatError(document, action);
  }
};

/** Throws unless the document is markdown: branches, checkpoints and suggestions are anchored to markdown text. */
export const assertMarkdown = (document: Markdown.Document, action: string): void => {
  if (Markdown.getFormat(document) !== 'markdown') {
    throw new FormatError(document, action);
  }
};

const accessorOf = (text: Text.Text): Doc.Accessor => Doc.createAccessor(text, ['content']);

/**
 * The document's body as markdown, whatever its format. A rich body is its markdown view (`toMarkdown`), which drops
 * what markdown cannot hold; a body in an unknown format is returned as stored.
 */
export const readMarkdown = (document: Markdown.Document, text: Text.Text): string =>
  Markdown.getFormat(document) === 'richtext' ? toMarkdown(readDoc(accessorOf(text))).markdown : text.content;

/**
 * Replaces the document's body with `markdown`. A rich body keeps every block whose markdown is unchanged, so only the
 * blocks that differ lose formatting markdown cannot hold.
 */
export const writeMarkdown = (document: Markdown.Document, text: Text.Text, markdown: string): void => {
  assertWritable(document);
  if (Markdown.getFormat(document) === 'richtext') {
    const accessor = accessorOf(text);
    updateDoc(accessor, mergeMarkdown(readDoc(accessor), markdown));
    return;
  }

  Obj.update(text, (text) => {
    TextOps.update(text, 'content', markdown);
  });
};

/**
 * Applies find-and-replace edits to the document's markdown and returns the result. A rich body is edited through its
 * markdown view, read and written in one step so no peer edit lands between them.
 */
export const applyEdits = (document: Markdown.Document, text: Text.Text, edits: readonly TextOps.Edit[]): string => {
  assertWritable(document);
  if (Markdown.getFormat(document) === 'richtext') {
    // An in-memory text, so the edits follow `Text.apply`'s rules exactly.
    const view = Text.make({ content: readMarkdown(document, text) });
    let markdown = '';
    Obj.update(view, (view) => {
      markdown = TextOps.apply(view, 'content', edits);
    });
    writeMarkdown(document, text, markdown);
    return markdown;
  }

  let markdown = '';
  Obj.update(text, (text) => {
    markdown = TextOps.apply(text, 'content', edits);
  });
  return markdown;
};

/** Writes markdown into a new rich document's body: the body must already be in a database. */
export const initRichText = (text: Text.Text, markdown: string): void => {
  updateDoc(accessorOf(text), fromMarkdown(markdown));
};

/**
 * The `from:to` comment anchor for a range of a rich text document's Markdown view, as `readMarkdown` returns it;
 * undefined when the range is outside the view.
 */
export const richRangeToAnchor = (text: Text.Text, range: { from: number; to: number }): string | undefined =>
  viewRangeToCursorRange(Doc.createAccessor(text, ['content']), range);
