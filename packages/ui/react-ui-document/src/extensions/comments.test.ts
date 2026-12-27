//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { describe, onTestFinished, test } from 'vitest';
import { Leaf, Slice } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { undo } from 'wordgard/history';
import { GardState } from 'wordgard/state';

import { getRangeText, readDoc, toCursorRange } from '../model/index.ts';
import { type TestHandle, accessorOf, createHandle, path } from '../model/testing.ts';
import { automerge, automergeDoc } from './automerge/index.ts';
import { createBasicExtensions } from './basic.ts';
import { type CommentAnchor, comments, createCommentCommand, getCommentRanges, revealComment } from './comments.ts';

const config = createBasicExtensions();

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The anchors two editors share, as a database would hold them. */
const createStore = () => {
  let anchors: CommentAnchor[] = [];
  const sinks = new Set<() => void>();
  const deleted: string[] = [];
  const activated: string[] = [];
  return {
    deleted,
    activated,
    get anchors() {
      return anchors;
    },
    add: (anchor: CommentAnchor) => {
      anchors = [...anchors, anchor];
      sinks.forEach((sink) => sink());
    },
    notify: () => sinks.forEach((sink) => sink()),
    options: (handle: TestHandle) => ({
      accessor: accessorOf(handle),
      getComments: () => anchors,
      subscribe: (sink: () => void) => {
        sinks.add(sink);
        return () => sinks.delete(sink);
      },
      onCreate: ({ cursor }: { cursor: string }) => {
        anchors = [...anchors, { id: `comment-${anchors.length + 1}`, cursor }];
        sinks.forEach((sink) => sink());
      },
      // A deleted comment's relation loses its anchor, as the comment source clears it.
      onDelete: ({ id }: { id: string }) => {
        deleted.push(id);
        anchors = anchors.filter((anchor) => anchor.id !== id);
        sinks.forEach((sink) => sink());
      },
      onUpdate: ({ id, cursor }: { id: string; cursor: string }) => {
        anchors = [...anchors.filter((anchor) => anchor.id !== id), { id, cursor }];
        sinks.forEach((sink) => sink());
      },
      onActivate: (id: string) => activated.push(id),
    }),
  };
};

const createEditor = (handle: TestHandle, extensions: GardState.Extension, initialValue = '') => {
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

/** The editor text a comment covers. */
const textOf = (editor: Wordgard, id: string): string | undefined => {
  const range = getCommentRanges(editor.state).find((comment) => comment.id === id);
  return range && Slice.get(editor.state.doc, range.from, range.to).textContent();
};

describe('comments', () => {
  test('a comment made in one editor highlights in another, and a click marks it current', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const first = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    const second = createEditor(handle, comments(store.options(handle)));
    await settle();

    first.dispatch({ selection: { anchor: 7, head: 12 } });
    expect(createCommentCommand(first)).toBe(true);
    await settle();

    expect(textOf(first, 'comment-1')).toBe('world');
    expect(textOf(second, 'comment-1')).toBe('world');
    const highlight = second.dom.querySelector('[data-comment-id="comment-1"]');
    expect(highlight?.textContent).toBe('world');
    expect(highlight?.getAttribute('data-current')).toBe('0');

    highlight?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    expect(store.activated).toEqual(['comment-1']);
    await settle();
    expect(second.dom.querySelector('[data-comment-id="comment-1"]')?.getAttribute('data-current')).toBe('1');
  });

  test('no comment from an empty selection', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello</p>');
    await settle();
    editor.dispatch({ selection: { anchor: 3 } });
    expect(createCommentCommand(editor)).toBe(false);
    expect(store.anchors).toEqual([]);
  });

  test('a range survives a concurrent edit before it', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const first = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    const second = createEditor(handle, comments(store.options(handle)));
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), first.state.doc, 7, 12) });

    first.dispatch({ changes: { from: 1, insert: [Leaf.text('Big ')] } });
    await settle();

    expect(textOf(first, 'a')).toBe('world');
    expect(textOf(second, 'a')).toBe('world');
  });

  test('a range across two blocks names its thread with a space where the block marker is', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>One</p><p>Two</p>');
    await settle();
    editor.dispatch({ selection: { anchor: 1, head: 9 } });
    createCommentCommand(editor);
    await settle();

    const [anchor] = store.anchors;
    expect(anchor && getRangeText(accessorOf(handle), anchor.cursor)).toBe('One Two');
  });

  test('deleting a comment’s text reports it deleted', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 7, 12) });

    editor.dispatch({ changes: { from: 7, to: 12 } });
    await settle();

    expect(store.deleted).toEqual(['a']);
  });

  test('only the editor that deleted a comment’s text reports it deleted', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const first = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    createEditor(handle, comments(store.options(handle)));
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), first.state.doc, 7, 12) });

    first.dispatch({ changes: { from: 7, to: 12 } });
    await settle();

    expect(store.deleted).toEqual(['a']);
  });

  test('undoing the deletion restores the comment and its anchor', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 7, 12) });

    editor.dispatch({ changes: { from: 7, to: 12 } });
    await settle();
    expect(store.anchors).toEqual([]);

    const spec = undo(editor, null);
    expect(spec).not.toBe(false);
    if (spec) {
      editor.dispatch(spec);
    }
    await settle();

    expect(textOf(editor, 'a')).toBe('world');
    const [anchor] = store.anchors;
    expect(anchor?.id).toBe('a');
    expect(anchor && getRangeText(accessorOf(handle), anchor.cursor)).toBe('world');
  });

  test('text typed at a comment’s end joins it and stays after the anchors refresh', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 1, 6) });

    editor.dispatch({ changes: { from: 6, insert: [Leaf.text('!')] } });
    await settle();
    expect(textOf(editor, 'a')).toBe('Hello!');

    store.notify();
    await settle();
    expect(textOf(editor, 'a')).toBe('Hello!');
  });

  test('an anchor on text the editor has not yet received resolves once the text arrives', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const accessor = accessorOf(handle);
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello</p>');
    await settle();

    // A peer's text and its comment reach the shared document before the editor applies the text.
    handle.change((doc) => A.splice(doc, path, 6, 0, ' there'));
    store.add({ id: 'b', cursor: toCursorRange(accessor, readDoc(accessor), 7, 12) });
    await settle();

    expect(textOf(editor, 'b')).toBe('there');
  });

  test('onChange runs once the edit is in the shared text', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const seen: (string | undefined)[] = [];
    const parent = window.document.createElement('div');
    window.document.body.appendChild(parent);
    // Listed before the sync, as the rich article lists them, so the comments update runs first.
    const editor = Wordgard.create({
      parent,
      doc: '<p>Hello</p>',
      config: [
        config,
        comments({ ...store.options(handle), onChange: () => seen.push(handle.doc().content) }),
        automerge(accessorOf(handle)),
      ],
    });
    onTestFinished(() => editor.dom.remove());
    await settle();

    editor.dispatch({ changes: { from: 6, insert: [Leaf.text('!')] } });
    await settle();

    expect(seen.at(-1)?.endsWith('Hello!')).toBe(true);
  });

  test('a caret move is reported only while the editor keeps focus', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const selected: (string | undefined)[] = [];
    const editor = createEditor(
      handle,
      comments({ ...store.options(handle), onSelect: ({ current }) => selected.push(current) }),
      '<p>Hello world</p>',
    );
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 7, 12) });
    const other = window.document.createElement('button');
    window.document.body.appendChild(other);
    onTestFinished(() => other.remove());

    editor.focus();
    editor.dispatch({ selection: { anchor: 8 } });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(selected).toEqual(['a']);

    editor.dispatch({ selection: { anchor: 2 } });
    await settle();
    other.focus();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(selected).toEqual(['a']);
  });

  test('comments added to a running editor through a compartment highlight their anchors', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const compartment = GardState.Compartment.define('comments');
    const editor = createEditor(handle, compartment.of([]), '<p>Hello world</p>');
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 7, 12) });

    editor.dispatch({ effects: compartment.reconfigure(comments(store.options(handle))) });
    await settle();

    expect(textOf(editor, 'a')).toBe('world');
    await expect.poll(() => editor.dom.querySelector('[data-comment-id="a"]')?.textContent).toBe('world');
  });

  test('reveal keeps a selection the user made', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 7, 12) });

    editor.dispatch({ selection: { anchor: 1, head: 4 } });
    expect(revealComment(editor, 'a')).toBe(true);
    expect([editor.state.selection.from, editor.state.selection.to]).toEqual([1, 4]);
  });

  test('reveal selects the comment and marks it current', async ({ expect }) => {
    const handle = createHandle();
    const store = createStore();
    const editor = createEditor(handle, comments(store.options(handle)), '<p>Hello world</p>');
    await settle();
    store.add({ id: 'a', cursor: toCursorRange(accessorOf(handle), editor.state.doc, 7, 12) });

    expect(revealComment(editor, 'missing')).toBe(false);
    expect(revealComment(editor, 'a')).toBe(true);
    expect(editor.state.selection.head).toBe(7);
    await settle();
    expect(editor.dom.querySelector('[data-comment-id="a"]')?.getAttribute('data-current')).toBe('1');
  });
});
