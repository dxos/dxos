//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';

import { Markdown, MarkdownContent, MarkdownOperation } from '#types';

const handler: Operation.WithHandler<typeof MarkdownOperation.Open> = MarkdownOperation.Open.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ doc }) {
      const document = yield* Database.load(doc);
      const text = yield* Database.load(document.content);
      // Agents see one format: a rich body is returned as its markdown view.
      const content = Obj.instanceOf(Markdown.Document, document)
        ? MarkdownContent.readMarkdown(document, text)
        : text.content;
      return { content };
    }),
  ),
);

export default handler;
