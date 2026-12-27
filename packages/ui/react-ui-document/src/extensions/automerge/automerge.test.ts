//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { describe, onTestFinished, test } from 'vitest';
import { Leaf } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

import { documentSchema, spansToDoc, updateDoc } from '../../model/index.ts';
import { TestHandle, accessorOf, createHandle, path } from '../../model/testing.ts';
import { createBasicExtensions } from '../basic.ts';
import { objects } from '../objects.ts';
import { automerge, automergeDoc } from './sync.ts';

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

const createEditor = (handle: TestHandle, initialValue = '', extensions: GardState.Extension = []) => {
  const parent = window.document.createElement('div');
  window.document.body.appendChild(parent);
  const editor = Wordgard.create({
    parent,
    doc: automergeDoc(accessorOf(handle)) ?? initialValue,
    config: [config, automerge(accessorOf(handle)), extensions],
  });
  onTestFinished(() => editor.dom.remove());
  return editor;
};

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('schema', () => {
  test('the model schema is the editor schema', ({ expect }) => {
    const editor = GardState.create({ config: [config, objects()] }).schema;
    const model = documentSchema();
    // `ImageSizeParser` only carries an HTML parse rule and is never applied, so documents never hold it.
    const names = (types: readonly { name: string }[]) =>
      types
        .map((type) => type.name)
        .filter((name) => name !== 'ImageSizeParser')
        .sort();
    expect(names(model.nodes)).toEqual(names(editor.nodes));
    expect(names(model.marks)).toEqual(names(editor.marks));
  });
});

describe('editor', () => {
  test('an empty editor does not write', async ({ expect }) => {
    const handle = createHandle();
    createEditor(handle);
    await settle();
    expect(handle.doc().content).toBe('');
  });

  test('initial content is written to an empty document', async ({ expect }) => {
    const handle = createHandle();
    const editor = createEditor(handle, '<p>Hello</p>');
    await settle();
    expect(read(handle, editor.state).eq(editor.state.doc)).toBe(true);
  });

  test('initial content without text is written', async ({ expect }) => {
    const handle = createHandle();
    const editor = createEditor(handle, '<hr>');
    await settle();
    expect(A.spans(handle.doc(), path).length).toBeGreaterThan(0);
    expect(read(handle, editor.state).eq(editor.state.doc)).toBe(true);
  });

  test('a local edit not yet flushed survives a remote change', async ({ expect }) => {
    const handle = createHandle();
    write(handle, createState('<p>ab</p>'));
    const editor = createEditor(handle);
    await settle();

    editor.dispatch({ changes: { from: 2, insert: [Leaf.text('X')] } });
    const remote = handle.fork();
    write(remote, createState('<p>abY</p>'));
    handle.merge(remote);
    await settle();
    await settle();

    expect(editor.state.doc.textContent()).toBe('aXbY');
    expect(read(handle, editor.state).textContent()).toBe('aXbY');
  });

  test('an edit appended to a remote change is written', async ({ expect }) => {
    const handle = createHandle();
    write(handle, createState('<p>ab</p>'));
    // Marks a document that a peer changed, as an extension reacting to remote edits might.
    const appender = Transaction.appender.of((transactions, state) =>
      transactions.some((transaction) => transaction.annotation(Transaction.remote)) &&
      !state.doc.textContent().startsWith('!')
        ? { changes: { from: 1, insert: [Leaf.text('!')] } }
        : null,
    );
    const editor = createEditor(handle, '', appender);
    await settle();

    const remote = handle.fork();
    write(remote, createState('<p>abY</p>'));
    handle.merge(remote);
    await settle();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await settle();

    expect(editor.state.doc.textContent()).toBe('!abY');
    expect(read(handle, editor.state).textContent()).toBe('!abY');
  });

  test('two editors stay in step', async ({ expect }) => {
    const handle = createHandle();
    write(handle, createState('<p>Hello</p>'));
    const editor1 = createEditor(handle);
    const editor2 = createEditor(handle);
    await settle();

    editor1.dispatch({ changes: { from: 6, insert: [Leaf.text(' world')] } });
    await settle();
    expect(editor2.state.doc.eq(editor1.state.doc)).toBe(true);
  });

  test('remote change keeps the local selection', async ({ expect }) => {
    const handle = createHandle();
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
