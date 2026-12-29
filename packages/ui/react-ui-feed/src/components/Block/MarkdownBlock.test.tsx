//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { EditorView } from '@codemirror/view';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, test } from 'vitest';

import { type XmlWidgetRegistry } from '@dxos/ui-editor';

import { MarkdownBlock, type MarkdownBlockProps } from './MarkdownBlock.tsx';
import { useWidgetData } from './widget-data.tsx';

// React's act() warns unless the environment says it is a test.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mount = () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = (props: MarkdownBlockProps) => act(() => root.render(<MarkdownBlock {...props} />));
  const text = () => EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)?.state.doc.toString();
  return { container, root, render, text };
};

describe('MarkdownBlock', () => {
  const mounted: ReturnType<typeof mount>[] = [];
  afterEach(() => {
    for (const { root, container } of mounted.splice(0)) {
      act(() => root.unmount());
      container.remove();
    }
  });

  test('an append after the view is rebuilt lands at the end of the new document', async () => {
    const block = mount();
    mounted.push(block);
    const registry: XmlWidgetRegistry = {};
    await block.render({ text: 'The first reply, long enough to matter.' });
    await block.render({ text: 'The first reply, long enough to matter.', registry });
    await block.render({ text: 'The first reply, long enough to matter. And more.', registry });
    expect(block.text()).toBe('The first reply, long enough to matter. And more.');
  });

  test('text that arrives with a rebuild is in the new document', async () => {
    const block = mount();
    mounted.push(block);
    const registry: XmlWidgetRegistry = {};
    await block.render({ text: 'The first reply.' });
    await block.render({ text: 'The first reply. And more.', registry });
    expect(block.text()).toBe('The first reply. And more.');
  });

  test('host extensions mount with the block', async () => {
    const block = mount();
    mounted.push(block);
    await block.render({ text: 'A reply.', extensions: EditorView.contentAttributes.of({ 'data-host': 'yes' }) });
    expect(block.container.querySelector('.cm-content')?.getAttribute('data-host')).toBe('yes');
  });

  test('new host extensions keep the selection', async () => {
    const block = mount();
    mounted.push(block);
    const text = 'A reply to select.';
    const attribute = (value: string) => EditorView.contentAttributes.of({ 'data-host': value });
    await block.render({ text, extensions: attribute('first') });
    const editor = block.container.querySelector<HTMLElement>('.cm-editor')!;
    const view = EditorView.findFromDOM(editor);
    view?.dispatch({ selection: { anchor: 2, head: 7 } });
    await block.render({ text, extensions: attribute('second') });
    expect(block.container.querySelector('.cm-editor')).toBe(editor);
    expect(block.container.querySelector('.cm-content')?.getAttribute('data-host')).toBe('second');
    expect(view?.state.selection.main).toMatchObject({ anchor: 2, head: 7 });
  });

  test('a link or image the host skips stays as source', async () => {
    const text = '![pixel](https://example.com/pixel.png) and [docs](https://dxos.org)';
    const [plain, skipped] = [mount(), mount()];
    mounted.push(plain, skipped);
    await plain.render({ text });
    await skipped.render({ text, markdown: { skip: ({ name }) => name === 'Image' } });
    expect(plain.container.querySelector('img[src]')).not.toBeNull();
    expect(skipped.container.querySelector('img[src]')).toBeNull();
    expect(skipped.container.textContent).toContain('![pixel](https://example.com/pixel.png)');
    expect(skipped.container.textContent).not.toContain('https://dxos.org');
  });

  test('a widget reads the value its tag names, and follows it while the text stays the same', async () => {
    const block = mount();
    mounted.push(block);
    const registry: XmlWidgetRegistry = {
      value: { block: true, Component: ({ data }) => <b>{String(useWidgetData(String(data)))}</b> },
    };
    const text = '<value data="1"></value>';
    await block.render({ text, registry, data: ['first', 'second'] });
    expect(block.container.querySelector('b')?.textContent).toBe('second');
    await block.render({ text, registry, data: ['first', 'changed'] });
    expect(block.container.querySelector('b')?.textContent).toBe('changed');
  });

  // CodeMirror stores each line break as one character, so `\r\n` text must be measured the same way.
  test('CRLF text appends without running past the document', async () => {
    const block = mount();
    mounted.push(block);
    await block.render({ text: 'one\r\ntwo' });
    await block.render({ text: 'one\r\ntwo\r\nthree' });
    expect(block.text()).toBe('one\ntwo\nthree');
  });
});
