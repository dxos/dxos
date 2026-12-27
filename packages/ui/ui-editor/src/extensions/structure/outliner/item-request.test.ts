//
// Copyright 2026 DXOS.org
//

import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { Trigger } from '@dxos/async';

import { createMarkdownExtensions } from '../../language/markdown/index.ts';
import { type ItemRequest, itemRequests, requestItem } from './item-request.ts';
import { outliner } from './outliner.ts';

const setup = (doc: string, caret = doc.length) => {
  const requests: ItemRequest[] = [];
  const answered = new Trigger();
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(caret),
      extensions: [itemRequests({ pending: 'Working' }), createMarkdownExtensions(), outliner()],
    }),
    parent: document.body,
  });
  onTestFinished(() => view.destroy());
  const send = () =>
    requestItem(view, async (request) => {
      requests.push(request);
      await answered.wait();
    });
  const pending = () => view.dom.querySelectorAll('[role="status"]').length;
  return { view, requests, answered, send, pending };
};

describe('requestItem', () => {
  test("sends the caret's item and leaves the text and the caret alone", ({ expect }) => {
    const doc = '- [ ] One\n- [ ] Find pricing\n- [ ] Two';
    const { view, requests, send } = setup(doc, 22);
    expect(send()).toBe(true);
    expect(requests).toEqual([{ text: 'Find pricing', anchor: '16:27' }]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.main.head).toBe(22);
  });

  test('an item is pending, and not sent again, until its request settles', async ({ expect }) => {
    const { view, requests, answered, send, pending } = setup('- One\n- Find pricing');
    send();
    expect(pending()).toBe(1);

    // An edit above moves the item; it is still the pending one.
    view.dispatch({ changes: { from: 2, insert: 'Number ' } });
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.line(2).to) });
    expect(send()).toBe(false);
    expect(requests).toHaveLength(1);

    answered.wake();
    await expect.poll(pending).toBe(0);
    expect(send()).toBe(true);
  });

  test('stays pending when an item is inserted at its start, or its answer nests items', ({ expect }) => {
    const { view, requests, send } = setup('- [ ] Find pricing');
    send();
    const pendingLine = () => view.dom.querySelector('[role="status"]')?.closest('.cm-line')?.textContent;

    view.dispatch({ changes: { from: 6, insert: 'Before\n- [ ] ' } });
    expect(pendingLine()).toContain('Find pricing');
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.line(2).to) });
    send();
    expect(requests).toHaveLength(1);

    const { from, to } = view.state.doc.line(2);
    view.dispatch({ changes: { from: from + 6, to, insert: 'Pricing\n  - [ ] Draft' } });
    expect(pendingLine()).toContain('Pricing');
  });

  test('sends an item of one character', ({ expect }) => {
    const { requests, send } = setup('- [ ] ?');
    expect(send()).toBe(true);
    expect(requests).toEqual([{ text: '?', anchor: '6:6' }]);
  });

  test('does not send an item with nothing in it', ({ expect }) => {
    for (const doc of ['- [ ] ', '- [ ]   ']) {
      const { requests, send } = setup(doc);
      expect(send()).toBe(false);
      expect(requests).toEqual([]);
    }
  });
});
