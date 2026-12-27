//
// Copyright 2026 DXOS.org
//

import { describe, onTestFinished, test } from 'vitest';
import { Leaf } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { undo } from 'wordgard/history';
import { GardState } from 'wordgard/state';

import { type SearchOptions, type SearchPanel, defaultSearchOptions } from '@dxos/ui-editor';

import { toHtml } from '../util/index.ts';
import { createBasicExtensions } from './basic.ts';
import { findDocumentMatches, openSearch, search } from './search.ts';

const find = (html: string, options: Partial<SearchOptions>) => {
  const { doc } = GardState.create({ doc: html, config: [createBasicExtensions()] });
  return findDocumentMatches(doc, { ...defaultSearchOptions, ...options }).map(({ from, to }) =>
    doc.textContent({ from, to }),
  );
};

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** An editor with its search open. */
const open = async (html: string, { from = 1, to = 1, readOnly = false } = {}) => {
  let panel: SearchPanel | undefined;
  const parent = window.document.createElement('div');
  window.document.body.appendChild(parent);
  const editor = Wordgard.create({
    parent,
    doc: html,
    selection: { anchor: from, head: to },
    config: [
      createBasicExtensions(),
      search({ onPanel: (next) => (panel = next) }),
      readOnly ? GardState.readOnly.of(true) : [],
    ],
  });
  onTestFinished(() => editor.dom.remove());
  openSearch(editor);
  await settle();
  if (!panel) {
    throw new Error('The search did not open.');
  }
  const { controller } = panel;
  return {
    editor,
    controller,
    isOpen: () => panel !== undefined,
    html: () => toHtml(editor.state.doc),
    selected: () => editor.state.doc.textContent(editor.state.selection),
    position: () => `${controller.status.current} of ${controller.status.count}`,
  };
};

describe('findDocumentMatches', () => {
  test('across marks, in every kind of block', ({ expect }) => {
    const html = '<h1>Garden</h1><ul><li><p>gar<strong>den</strong>er</p></li></ul><pre><code>a\ngarden</code></pre>';
    expect(find(html, { search: 'garden' })).toEqual(['Garden', 'garden', 'garden']);
  });

  test('never across blocks', ({ expect }) => {
    expect(find('<p>one</p><p>two</p>', { search: 'one\\s*two', regexp: true })).toEqual([]);
    expect(find('<p>one</p><p>two</p>', { search: '^two$', regexp: true })).toEqual(['two']);
  });

  test('lines of code', ({ expect }) => {
    const html = '<pre><code>a\ngarden\nb</code></pre>';
    expect(find(html, { search: '^garden$', regexp: true })).toEqual(['garden']);
  });

  test('never a chip or an image', ({ expect }) => {
    expect(find('<p>a<img src="https://example.com/a.png">b</p>', { search: '.+', regexp: true })).toEqual(['a', 'b']);
  });

  test('after an empty block and characters outside the basic plane', ({ expect }) => {
    expect(find('<p></p><p>😀 garden</p><p>garden</p>', { search: 'garden' })).toEqual(['garden', 'garden']);
  });
});

describe('search', () => {
  test('opens with the selected text, and closes', async ({ expect }) => {
    const { controller, position, isOpen } = await open('<p>one two one</p>', { from: 1, to: 4 });
    expect(controller.status.options.search).toBe('one');
    expect(position()).toBe('1 of 2');
    controller.close();
    await settle();
    expect(isOpen()).toBe(false);
  });

  test('selects the first match from the selection on, then steps round', async ({ expect }) => {
    const { controller, position } = await open('<p>one two one</p><p>one</p>', { from: 5, to: 5 });
    controller.setOptions({ search: 'one' });
    expect(position()).toBe('2 of 3');
    controller.next();
    controller.next();
    expect(position()).toBe('1 of 3');
    controller.previous();
    expect(position()).toBe('3 of 3');
  });

  test('follows edits to the document', async ({ expect }) => {
    const { editor, controller } = await open('<p>one</p>');
    controller.setOptions({ search: 'one' });
    editor.dispatch({ changes: { from: 1, insert: [Leaf.text('one ')] } });
    await settle();
    expect(controller.status.count).toBe(2);
  });

  test('replaces a match and selects the next, keeping marks', async ({ expect }) => {
    const { controller, html, selected } = await open('<p><strong>one</strong> two one</p>');
    controller.setOptions({ search: 'one' });
    controller.setOptions({ replace: 'three' });
    controller.replace();
    expect(html()).toBe('<p><strong>three</strong> two one</p>');
    expect(selected()).toBe('one');
  });

  test('replaces every match in one step to undo', async ({ expect }) => {
    const { editor, controller, html } = await open('<p>a1 b2</p><p>c3</p>');
    controller.setOptions({ search: '([a-z])(\\d)', regexp: true });
    controller.setOptions({ replace: '$2$1' });
    controller.replaceAll();
    expect(html()).toBe('<p>1a 2b</p><p>3c</p>');
    const spec = undo(editor, null);
    if (spec) {
      editor.dispatch(spec);
    }
    expect(html()).toBe('<p>a1 b2</p><p>c3</p>');
  });

  test('replaces the text around an image, and keeps the lines of code', async ({ expect }) => {
    const before = '<p>a<img src="https://example.com/a.png">b</p><pre><code>one\ntwo</code></pre>';
    const { controller, html } = await open(before);
    const same = html();
    controller.setOptions({ search: '[^]+', regexp: true });
    controller.setOptions({ replace: '$&' });
    controller.replaceAll();
    expect(html()).toBe(same);
    controller.setOptions({ replace: 'c' });
    controller.replaceAll();
    expect(html()).toBe('<p>c<img src="https://example.com/a.png">c</p><pre><code>c</code></pre>');
  });

  test('a match on part of a character is stepped to, but not replaced', async ({ expect }) => {
    const { controller, html, position } = await open('<p>\uFB03 f</p>');
    controller.setOptions({ search: 'f' });
    controller.setOptions({ replace: 'X' });
    expect(position()).toBe('1 of 2');
    controller.replace();
    expect(html()).toBe('<p>\uFB03 f</p>');
    expect(position()).toBe('2 of 2');
    controller.replaceAll();
    expect(html()).toBe('<p>\uFB03 X</p>');
  });

  test('opened again, selects the first match of the last search', async ({ expect }) => {
    const { editor, controller, selected } = await open('<p>one two one</p>');
    controller.setOptions({ search: 'one' });
    controller.close();
    editor.dispatch({ selection: { anchor: 5 } });
    openSearch(editor);
    expect(selected()).toBe('one');
    expect(editor.state.selection.from).toBe(9);
  });

  test('an empty replacement deletes', async ({ expect }) => {
    const { controller, html } = await open('<p>one two</p><p>one</p>');
    controller.setOptions({ search: 'one ?', regexp: true });
    controller.replaceAll();
    expect(html()).toBe('<p>two</p><p></p>');
  });

  test('a read-only document is searched but not changed', async ({ expect }) => {
    const { controller, html, position } = await open('<p>one</p>', { readOnly: true });
    controller.setOptions({ search: 'one' });
    expect(position()).toBe('1 of 1');
    expect(controller.status.readOnly).toBe(true);
    controller.replaceAll();
    expect(html()).toBe('<p>one</p>');
  });

  test('draws a bounded number of highlights', async ({ expect }) => {
    const { editor, controller } = await open(`<p>${'a '.repeat(1_500)}</p>`);
    controller.setOptions({ search: 'a' });
    expect(controller.status.count).toBe(1_500);
    await settle();
    expect(editor.dom.querySelectorAll('.dx-search-match')).toHaveLength(1_000);
    controller.previous();
    await settle();
    expect(editor.dom.querySelectorAll('.dx-search-match[data-current="1"]')).toHaveLength(1);
  });
});
