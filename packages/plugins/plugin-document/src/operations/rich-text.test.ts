//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { Leaf, Mark, Plot } from 'wordgard/doc';
import { Color, Paragraph } from 'wordgard/types';

import { WithProperties } from '@dxos/app-toolkit/testing';
import * as Operation from '@dxos/compute/Operation';
import { Database, Ref } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { TestHelpers } from '@dxos/effect/testing';
import { EID, EntityId } from '@dxos/keys';
import { documentSchema, readDoc, toMarkdown, updateDoc } from '@dxos/react-ui-document/model';
import { setDeep } from '@dxos/util';

import { OperationTestLayer } from '#testing';
import { Markdown, MarkdownContent, MarkdownOperation } from '#types';

EntityId.dangerouslyDisableRandomness();

/** A rich document in the database, its body written from `markdown`. */
const addRichDocument = (markdown: string) =>
  Effect.gen(function* () {
    const doc = Markdown.make({ name: 'Rich', format: 'richtext' });
    yield* Database.add(doc);
    const text = yield* Database.load(doc.content);
    MarkdownContent.initRichText(text, markdown);
    return { doc, text };
  });

describe('rich text documents', () => {
  it.effect(
    'Open returns the markdown view',
    Effect.fnUntraced(
      function* (_) {
        const { doc } = yield* addRichDocument('# Title\n\nSome **bold** text.\n');
        const { content } = yield* Operation.invoke(MarkdownOperation.Open, { doc: Ref.make(doc) });
        expect(content).toBe('# Title\n\nSome **bold** text.\n');
      },
      WithProperties,
      Effect.provide(OperationTestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'Update edits through the markdown view and keeps untouched formatting',
    Effect.fnUntraced(
      function* (_) {
        const { doc, text } = yield* addRichDocument('First\n\nSecond\n');
        // A red paragraph, which markdown cannot hold.
        const accessor = Doc.createAccessor(text, ['content']);
        const red = Paragraph.create([Leaf.text('Red', Color.of('red').addToSet(Mark.none))]);
        updateDoc(accessor, documentSchema().doc([...readDoc(accessor).content, red]));

        yield* Operation.invoke(MarkdownOperation.Update, {
          doc: Ref.make(doc),
          edits: [{ oldString: 'Second', newString: '## Second' }],
        });

        const stored = readDoc(accessor);
        expect(toMarkdown(stored).markdown).toBe('First\n\n## Second\n\nRed\n');
        expect(stored.content[1].name).toBe('Heading');
        const last = stored.content[2];
        const leaf = last instanceof Plot ? last.content[0] : undefined;
        expect(leaf?.marks.map((mark) => mark.name)).toEqual([Color.name]);
      },
      WithProperties,
      Effect.provide(OperationTestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'Branches are refused',
    Effect.fnUntraced(
      function* (_) {
        const { doc } = yield* addRichDocument('Text\n');
        const exit = yield* Operation.invoke(MarkdownOperation.CreateBranch, { doc: Ref.make(doc), name: 'x' }).pipe(
          Effect.exit,
        );
        expect(exit._tag).toBe('Failure');
        expect(String(exit)).toContain('richtext');
      },
      WithProperties,
      Effect.provide(OperationTestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a format from a newer build is read-only',
    Effect.fnUntraced(
      function* (_) {
        const doc = Markdown.make({ name: 'Future', content: 'Body' });
        yield* Database.add(doc);
        // Written as a newer build would, past this build's schema.
        const accessor = Doc.createAccessor(doc, ['format']);
        accessor.handle.change((root) => {
          setDeep(root, accessor.path, 'future');
        });
        expect(Markdown.getFormat(doc)).toBe('unknown');
        const exit = yield* Operation.invoke(MarkdownOperation.Update, {
          doc: Ref.make(doc),
          edits: [{ oldString: 'Body', newString: 'Edited' }],
        }).pipe(Effect.exit);
        expect(exit._tag).toBe('Failure');
        const text = yield* Database.load(doc.content);
        expect(text.content).toBe('Body');
      },
      WithProperties,
      Effect.provide(OperationTestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'Copy as rich text makes a rich document and leaves the original alone',
    Effect.fnUntraced(
      function* (_) {
        const source = Markdown.make({ name: 'Notes', content: '# Notes\n\n- [ ] a task\n' });
        yield* Database.add(source);
        const { id } = yield* Operation.invoke(MarkdownOperation.CopyAsRichText, { doc: Ref.make(source) });

        const copy = yield* Database.resolve(EID.parse(id), Markdown.Document);
        expect(copy.name).toBe('Notes (rich text)');
        expect(Markdown.getFormat(copy)).toBe('richtext');
        const text = yield* Database.load(copy.content);
        expect(MarkdownContent.readMarkdown(copy, text)).toBe('# Notes\n\n- [ ] a task\n');
        expect((yield* Database.load(source.content)).content).toBe('# Notes\n\n- [ ] a task\n');
      },
      WithProperties,
      Effect.provide(OperationTestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
