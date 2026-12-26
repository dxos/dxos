//
// Copyright 2026 DXOS.org
//

import { closeSearchPanel, findNext, openSearchPanel } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { type SearchPanel } from './controller.ts';
import { searchPanel } from './search-panel.ts';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** An editor with its search open. */
const open = async (doc: string, anchor = 0) => {
  let panel: SearchPanel | undefined;
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: { anchor }, extensions: [searchPanel((next) => (panel = next))] }),
  });
  onTestFinished(() => view.destroy());
  openSearchPanel(view);
  await settle();
  if (!panel) {
    throw new Error('The search did not open.');
  }
  const { controller } = panel;
  return {
    view,
    controller,
    text: () => view.state.doc.toString(),
    selection: () => {
      const { from, to } = view.state.selection.main;
      return [from, to];
    },
  };
};

describe('searchPanel', () => {
  test('replaces and steps through the matches it counts, which are never empty', async ({ expect }) => {
    const { view, controller, text, selection } = await open('baab a');
    controller.setOptions({ search: 'a*', regexp: true });
    controller.setOptions({ replace: 'X' });
    expect(controller.status.count).toBe(2);
    expect(selection()).toEqual([1, 3]);
    controller.next();
    expect(selection()).toEqual([5, 6]);
    findNext(view);
    expect(selection()).toEqual([1, 3]);
    controller.replaceAll();
    expect(text()).toBe('bXb X');
  });

  test('opened again, selects the first match of the last search and counts the same', async ({ expect }) => {
    const { view, controller, text, selection } = await open('baab a');
    controller.setOptions({ search: 'a*', regexp: true, replace: 'X' });
    closeSearchPanel(view);
    view.dispatch({ selection: { anchor: 4 } });
    openSearchPanel(view);
    await settle();
    expect(selection()).toEqual([5, 6]);
    controller.replaceAll();
    expect(text()).toBe('bXb X');
  });

  test('a panel closed at once changes nothing', async ({ expect }) => {
    const { view, controller, selection } = await open('one two one');
    controller.setOptions({ search: 'one' });
    closeSearchPanel(view);
    view.dispatch({ selection: { anchor: 4 } });
    openSearchPanel(view);
    closeSearchPanel(view);
    await settle();
    expect(selection()).toEqual([4, 4]);
  });
});
