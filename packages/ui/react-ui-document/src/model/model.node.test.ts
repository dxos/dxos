// @vitest-environment node

//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { Leaf, Plot } from 'wordgard/doc';
import { Paragraph } from 'wordgard/types';

import { ObjectLabel, ObjectLink, createObjectNode } from './objects.ts';
import { documentSchema } from './schema.ts';
import { docToSpans, spansToDoc } from './spans.ts';

describe('model', () => {
  test('the model schema holds every block the editor writes', ({ expect }) => {
    const names = documentSchema().nodes.map((type) => type.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Paragraph',
        'Heading',
        'CodeBlock',
        'Blockquote',
        'HorizontalRule',
        'BulletList',
        'OrderedList',
        'ListItem',
        'Image',
        'LineBreak',
        'ObjectLink',
        'ObjectEmbed',
        'Table',
      ]),
    );
  });

  test('a labelled object link survives the spans', ({ expect }) => {
    const schema = documentSchema();
    const link = createObjectNode(ObjectLink, { url: 'echo:/abc', label: 'Ada' });
    const doc = schema.doc([Paragraph.create([Leaf.text('see '), link])]);
    const copy = spansToDoc(schema, docToSpans(doc));
    expect(copy.eq(doc)).toBe(true);
    const paragraph = copy.content[0];
    expect(paragraph instanceof Plot && paragraph.content[1].mark(ObjectLabel)).toBe('Ada');
  });
});
