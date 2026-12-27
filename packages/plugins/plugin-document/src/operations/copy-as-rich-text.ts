//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import { Markdown, MarkdownContent, MarkdownOperation } from '#types';

const handler: Operation.WithHandler<typeof MarkdownOperation.CopyAsRichText> = MarkdownOperation.CopyAsRichText.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ doc }) {
      const { db } = yield* Database.Service;
      const source = yield* Database.load(doc);
      MarkdownContent.assertMarkdown(source, 'copy as rich text');
      const markdown = (yield* Database.load(source.content)).content;

      const copy = Markdown.make({ name: `${Obj.getLabel(source) ?? 'Untitled'} (rich text)`, format: 'richtext' });
      const { id } = yield* Operation.invoke(SpaceOperation.AddObject, { object: copy }, { spaceId: db.spaceId });
      // The body is written once the copy is in the database: rich text is stored as Automerge spans.
      MarkdownContent.initRichText(yield* Database.load(copy.content), markdown);
      yield* Database.flush();

      return { id };
    }),
  ),
);

export default handler;
