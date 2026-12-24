//
// Copyright 2026 DXOS.org
//

import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { Trigger } from '@dxos/async';

import { createMarkdownExtensions } from '../../language/markdown/index.ts';
import { type ItemRequest, itemRequests } from './item-request.ts';
import { outliner } from './outliner.ts';

const setup = (doc: string, caret = doc.length, last = false) => {
  const requests: ItemRequest[] = [];
  const answered = new Trigger();
  const requestExtension = itemRequests({
    names: ['Kai'],
    pending: 'Working',
    onRequest: async (request) => {
      requests.push(request);
      await answered.wait();
    },
  });
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(caret),
      extensions: [last ? [] : requestExtension, createMarkdownExtensions(), outliner(), last ? requestExtension : []],
    }),
    parent: document.body,
  });
  onTestFinished(() => view.destroy());
  const enter = () => runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor');
  const pending = () => view.dom.querySelectorAll('[role="status"]').length;
  return { view, requests, answered, enter, pending };
};

describe('itemRequests', () => {
  test.for([false, true])(
    'Enter sends the item and continues below it (after the outliner: %s)',
    (last, { expect }) => {
      // The caret is inside the request, which Enter must not split.
      const { view, requests, enter } = setup('- [ ] One\n- [ ] @kai find pricing', 22, last);
      enter();
      expect(requests).toEqual([{ text: '@kai find pricing', anchor: '16:32' }]);
      expect(view.state.doc.toString()).toBe('- [ ] One\n- [ ] @kai find pricing\n- [ ] ');
    },
  );

  test('an item is pending, and not sent again, until its request settles', async ({ expect }) => {
    const { view, requests, answered, enter, pending } = setup('- One\n- find pricing @Kai');
    enter();
    expect(pending()).toBe(1);

    // An edit above moves the item; it is still the pending one.
    view.dispatch({ changes: { from: 2, insert: 'Number ' } });
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.line(2).to) });
    enter();
    expect(requests).toHaveLength(1);

    answered.wake();
    await expect.poll(pending).toBe(0);
  });

  test('stays pending when an item is inserted at its start, or its answer nests items', ({ expect }) => {
    const { view, requests, enter } = setup('- [ ] @Kai find pricing');
    enter();
    const pendingLine = () => view.dom.querySelector('[role="status"]')?.closest('.cm-line')?.textContent;

    view.dispatch({ changes: { from: 6, insert: 'Before\n- [ ] ' } });
    expect(pendingLine()).toContain('@Kai find pricing');
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.line(2).to) });
    enter();
    expect(requests).toHaveLength(1);

    const { from, to } = view.state.doc.line(2);
    view.dispatch({ changes: { from: from + 6, to, insert: 'Pricing\n  - [ ] Draft' } });
    expect(pendingLine()).toContain('Pricing');
  });

  test('leaves other items alone', ({ expect }) => {
    for (const doc of [
      '- [ ] One',
      '- [ ] mail kai@example.com',
      '- [ ] @Kai ',
      '- [ ] @Kaiser roll',
      '- [ ] Kai said',
    ]) {
      const { requests, enter } = setup(doc);
      enter();
      expect(requests).toEqual([]);
    }
  });
});
