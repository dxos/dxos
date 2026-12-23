//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { describe, test } from 'vitest';
import { inlineSchema } from 'wordgard/schema';
import { GardState } from 'wordgard/state';

import { diffDocs } from './diff.ts';
import { indexToPosition, positionToIndex } from './positions.ts';
import { documentSchemaExtensions } from './schema.ts';
import { docToSpans, spansToDoc } from './spans.ts';
import { TestHandle, accessorOf, createHandle, path } from './testing.ts';
import { updateDoc } from './update.ts';

// HTML fixtures need happy-dom to parse; the DOM-free tests are in `model.node.test.ts`.
const createState = (html: string) => GardState.create({ doc: html, config: documentSchemaExtensions() });

const document = [
  '<h2>Title</h2>',
  '<p>Plain <strong>bold <em>both</em></strong> and <a href="https://wordgard.net">a link</a>.</p>',
  '<ul><li><p>One</p></li><li><p>Two</p><ul><li><p>Nested</p></li></ul></li></ul>',
  '<ol start="3"><li><p>Three</p></li></ol>',
  '<blockquote><p>Quote</p></blockquote>',
  '<pre data-language="typescript"><code>const x = 1;\nconst y = 2;</code></pre>',
  '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>',
  '<p>Line<br>break</p>',
].join('');

const write = (handle: TestHandle, state: GardState) => updateDoc(accessorOf(handle), state.doc);

const read = (handle: TestHandle, state: GardState) => spansToDoc(state.schema, A.spans(handle.doc(), path));

describe('spans', () => {
  test('round trip', ({ expect }) => {
    const state = createState(document);
    const doc = spansToDoc(state.schema, docToSpans(state.doc));
    expect(doc.eq(state.doc)).toBe(true);
  });

  test('round trip through Automerge', ({ expect }) => {
    const state = createState(document);
    const handle = createHandle();
    write(handle, state);
    expect(read(handle, state).eq(state.doc)).toBe(true);
  });

  test('plain text becomes paragraphs', ({ expect }) => {
    const state = createState('<p></p>');
    const doc = spansToDoc(state.schema, [{ type: 'text', value: 'one\ntwo' }]);
    expect(doc.eq(createState('<p>one</p><p>two</p>').doc)).toBe(true);
  });

  test('an inline document keeps its text', ({ expect }) => {
    const state = GardState.create({
      doc: 'Plain <strong>bold</strong>',
      config: inlineSchema(),
    });
    expect(state.doc.textContent()).toBe('Plain bold');
    const doc = spansToDoc(state.schema, docToSpans(state.doc));
    expect(doc.eq(state.doc)).toBe(true);
  });

  test('a code block keeps its lines', ({ expect }) => {
    const state = createState('<pre><code>one\ntwo</code></pre><p>after</p>');
    const handle = createHandle();
    write(handle, state);
    expect(read(handle, state).eq(state.doc)).toBe(true);
  });

  test('a newline written into a code block is a line break', ({ expect }) => {
    const state = createState('<p></p>');
    const doc = spansToDoc(state.schema, [
      { type: 'block', value: { type: 'CodeBlock', parents: [] } },
      { type: 'text', value: 'one\ntwo', marks: { Code: true } },
    ]);
    expect(doc.eq(createState('<pre><code>one\ntwo</code></pre>').doc)).toBe(true);
  });

  test('no spans make the empty document', ({ expect }) => {
    const state = createState('<p></p>');
    expect(spansToDoc(state.schema, []).eq(state.doc)).toBe(true);
  });

  test('missing parents are recreated', ({ expect }) => {
    const state = createState('<p></p>');
    const doc = spansToDoc(state.schema, [
      { type: 'block', value: { type: 'Paragraph', parents: ['BulletList', 'ListItem'] } },
      { type: 'text', value: 'orphan' },
    ]);
    expect(doc.eq(createState('<ul><li><p>orphan</p></li></ul>').doc)).toBe(true);
  });
});

describe('diff', () => {
  test('replaces only the changed text', ({ expect }) => {
    const before = createState('<p>Hello world</p><p>Unchanged</p>');
    const after = createState('<p>Hello there world</p><p>Unchanged</p>');
    const change = diffDocs(before.doc, after.doc);
    expect(change).toMatchObject({ from: 7, to: 7 });
    const next = before.update({ changes: change ?? [] }).state;
    expect(next.doc.eq(after.doc)).toBe(true);
  });

  test('structural change', ({ expect }) => {
    const before = createState(document);
    const after = createState(document.replace('<h2>Title</h2>', '<h1>Title</h1><p>New</p>'));
    const next = before.update({ changes: diffDocs(before.doc, after.doc) ?? [] }).state;
    expect(next.doc.eq(after.doc)).toBe(true);
  });

  test('equal documents', ({ expect }) => {
    const state = createState(document);
    expect(diffDocs(state.doc, createState(document).doc)).toBeNull();
  });
});

describe('positions', () => {
  test('editor positions and Automerge indices', ({ expect }) => {
    // Automerge text: [P] a b [P] c d — one marker per paragraph; the editor also counts close tokens.
    const { doc } = createState('<p>ab</p><p>cd</p>');
    expect([1, 2, 3, 5, 7].map((pos) => positionToIndex(doc, pos))).toEqual([1, 2, 3, 4, 6]);
    expect([1, 2, 3, 4, 6].map((index) => indexToPosition(doc, index))).toEqual([1, 2, 3, 5, 7]);
  });

  test('every text position round trips', ({ expect }) => {
    const { doc } = createState(document);
    const positions: number[] = [];
    doc.iterate((node, pos) => {
      if (node.isText) {
        for (let offset = 0; offset <= node.length; offset++) {
          positions.push(pos + offset);
        }
      }
    });
    expect(positions.length).toBeGreaterThan(0);
    for (const pos of positions) {
      expect(indexToPosition(doc, positionToIndex(doc, pos))).toBe(pos);
    }
  });
});

describe('merge', () => {
  test('concurrent edits to different blocks', ({ expect }) => {
    const base = createState('<p>First</p><p>Second</p>');
    const peer1 = createHandle();
    write(peer1, base);
    const peer2 = peer1.fork();

    write(peer1, createState('<p>First edited</p><p>Second</p>'));
    write(peer2, createState('<p>First</p><p>Second <strong>bold</strong></p>'));
    peer1.merge(peer2);

    expect(read(peer1, base).eq(createState('<p>First edited</p><p>Second <strong>bold</strong></p>').doc)).toBe(true);
  });

  test('peers that both write first keep both texts', ({ expect }) => {
    const peer1 = createHandle();
    const peer2 = peer1.fork();
    write(peer1, createState('<p>one</p>'));
    write(peer2, createState('<p>two</p>'));
    peer1.merge(peer2);
    expect(read(peer1, createState('<p></p>')).textContent()).toMatch(/^(one\ntwo|two\none)$/);
  });

  test('a write never creates the field', ({ expect }) => {
    const handle = new TestHandle();
    expect(() => write(handle, createState('<p>one</p>'))).toThrow(/rich-text field/);
    expect(handle.doc().content).toBeUndefined();
  });

  test('concurrent typing in one paragraph', ({ expect }) => {
    const base = createState('<p>ac</p>');
    const peer1 = createHandle();
    write(peer1, base);
    const peer2 = peer1.fork();

    write(peer1, createState('<p>abc</p>'));
    write(peer2, createState('<p>acd</p>'));
    peer1.merge(peer2);

    expect(read(peer1, base).eq(createState('<p>abcd</p>').doc)).toBe(true);
  });
});
