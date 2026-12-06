//
// Copyright 2026 DXOS.org
//

import { next as A, type Heads } from '@automerge/automerge';
import { describe, onTestFinished, test } from 'vitest';
import { Leaf } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { type Doc } from '@dxos/echo-doc';

import { createBasicExtensions } from '../basic.ts';
import { diffDocs } from './diff.ts';
import { indexToPosition, positionToIndex } from './positions.ts';
import { docToSpans, spansToDoc } from './spans.ts';
import { automerge, automergeDoc, updateDoc } from './sync.ts';

type TestDoc = { content?: string };

const path = ['content'];

/** An in-memory Automerge handle; `merge` delivers another peer's changes, as replication would. */
class TestHandle implements Doc.Handle<TestDoc> {
  #doc: A.Doc<TestDoc>;
  readonly #listeners = new Set<() => void>();

  constructor(doc: A.Doc<TestDoc> = A.from<TestDoc>({})) {
    this.#doc = doc;
  }

  doc(): A.Doc<TestDoc> {
    return this.#doc;
  }

  change(callback: A.ChangeFn<TestDoc>): void {
    this.#doc = A.change(this.#doc, callback);
    this.#notify();
  }

  changeAt(heads: Heads, callback: A.ChangeFn<TestDoc>): Heads | undefined {
    const { newDoc, newHeads } = A.changeAt(this.#doc, heads, callback);
    this.#doc = newDoc;
    this.#notify();
    return newHeads ?? undefined;
  }

  merge(other: TestHandle): void {
    this.#doc = A.merge(this.#doc, A.clone(other.doc()));
    this.#notify();
  }

  fork(): TestHandle {
    return new TestHandle(A.clone(this.#doc));
  }

  addListener(_event: 'change', listener: () => void): void {
    this.#listeners.add(listener);
  }

  removeListener(_event: 'change', listener: () => void): void {
    this.#listeners.delete(listener);
  }

  #notify(): void {
    this.#listeners.forEach((listener) => listener());
  }
}

const accessorOf = (handle: TestHandle): Doc.Accessor<TestDoc> => ({ handle, path });

const config = createBasicExtensions({ tables: true, codeHighlighting: true });

const createState = (html: string) => GardState.create({ doc: html, config });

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

/** Writes a state's document to the handle as the editor would. */
const write = (handle: TestHandle, state: GardState) => updateDoc(accessorOf(handle), state.doc);

const read = (handle: TestHandle, state: GardState) => spansToDoc(state.schema, A.spans(handle.doc(), path));

const createEditor = (handle: TestHandle, initialValue = '') => {
  const parent = window.document.createElement('div');
  window.document.body.appendChild(parent);
  const editor = Wordgard.create({
    parent,
    doc: automergeDoc(accessorOf(handle)) ?? initialValue,
    config: [config, automerge(accessorOf(handle))],
  });
  onTestFinished(() => editor.dom.remove());
  return editor;
};

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('spans', () => {
  test('round trip', ({ expect }) => {
    const state = createState(document);
    const doc = spansToDoc(state.schema, docToSpans(state.doc));
    expect(doc.eq(state.doc)).toBe(true);
  });

  test('round trip through Automerge', ({ expect }) => {
    const state = createState(document);
    const handle = new TestHandle();
    write(handle, state);
    expect(read(handle, state).eq(state.doc)).toBe(true);
  });

  test('plain text becomes paragraphs', ({ expect }) => {
    const state = createState('<p></p>');
    const doc = spansToDoc(state.schema, [{ type: 'text', value: 'one\ntwo' }]);
    expect(doc.eq(createState('<p>one</p><p>two</p>').doc)).toBe(true);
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
    const peer1 = new TestHandle();
    write(peer1, base);
    const peer2 = peer1.fork();

    write(peer1, createState('<p>First edited</p><p>Second</p>'));
    write(peer2, createState('<p>First</p><p>Second <strong>bold</strong></p>'));
    peer1.merge(peer2);

    expect(read(peer1, base).eq(createState('<p>First edited</p><p>Second <strong>bold</strong></p>').doc)).toBe(true);
  });

  test('concurrent typing in one paragraph', ({ expect }) => {
    const base = createState('<p>ac</p>');
    const peer1 = new TestHandle();
    write(peer1, base);
    const peer2 = peer1.fork();

    write(peer1, createState('<p>abc</p>'));
    write(peer2, createState('<p>acd</p>'));
    peer1.merge(peer2);

    expect(read(peer1, base).eq(createState('<p>abcd</p>').doc)).toBe(true);
  });
});

describe('editor', () => {
  test('an empty editor does not write', async ({ expect }) => {
    const handle = new TestHandle();
    createEditor(handle);
    await settle();
    expect(handle.doc().content).toBeUndefined();
  });

  test('initial content is written to an empty document', async ({ expect }) => {
    const handle = new TestHandle();
    const editor = createEditor(handle, '<p>Hello</p>');
    await settle();
    expect(read(handle, editor.state).eq(editor.state.doc)).toBe(true);
  });

  test('two editors stay in step', async ({ expect }) => {
    const handle = new TestHandle();
    write(handle, createState('<p>Hello</p>'));
    const editor1 = createEditor(handle);
    const editor2 = createEditor(handle);
    await settle();

    editor1.dispatch({ changes: { from: 6, insert: [Leaf.text(' world')] } });
    await settle();
    expect(editor2.state.doc.eq(editor1.state.doc)).toBe(true);
  });

  test('remote change keeps the local selection', async ({ expect }) => {
    const handle = new TestHandle();
    write(handle, createState('<p>world</p>'));
    const editor = createEditor(handle);
    await settle();
    editor.dispatch({ selection: { anchor: 6 } });

    write(handle, createState('<p>hello world</p>'));
    await settle();
    expect(editor.state.doc.eq(createState('<p>hello world</p>').doc)).toBe(true);
    expect(editor.state.selection.head).toBe(12);
  });
});
