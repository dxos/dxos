//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { GardState } from 'wordgard/state';

import { docToSpans, spansToDoc } from './automerge/index.ts';
import { createBasicExtensions } from './basic.ts';
import { ObjectEmbed, ObjectLabel, ObjectLink, objects } from './objects.ts';

const html = [
  '<p>Part of <a href="echo:///dxos" data-object="link" data-label="DXOS"></a>.</p>',
  '<div data-embed="echo:///echo" data-label="ECHO"></div>',
  '<p>A <a href="https://dxos.org">page</a>.</p>',
].join('');

const createState = () => GardState.create({ doc: html, config: [createBasicExtensions(), objects()] });

describe('objects', () => {
  test('object links and embeds are parsed; other links stay links', ({ expect }) => {
    const { doc } = createState();
    const nodes: string[] = [];
    doc.iterate(0, doc.length, (node) => {
      if (node.type === ObjectLink || node.type === ObjectEmbed) {
        nodes.push(`${node.name}:${String(node.tag.param)}:${node.mark(ObjectLabel)}`);
      }
    });
    expect(nodes).toEqual(['ObjectLink:echo:///dxos:DXOS', 'ObjectEmbed:echo:///echo:ECHO']);
    expect(doc.textContent()).toContain('page');
  });

  test('round trip through the Automerge encoding', ({ expect }) => {
    const { doc, schema } = createState();
    expect(spansToDoc(schema, docToSpans(doc)).eq(doc)).toBe(true);
  });
});
