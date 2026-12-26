//
// Copyright 2026 DXOS.org
//

import { closeSearchPanel, openSearchPanel, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { type SearchPanel } from './controller.ts';
import { searchPanel } from './search-panel.ts';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** An editor with its search open. */
const open = async (doc: string, anchor = 0) => {
  let panel: SearchPanel | undefined;
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor },
      extensions: [keymap.of(searchKeymap), searchPanel((next) => (panel = next))],
    }),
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
    runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F3' }), 'editor');
    expect(selection()).toEqual([1, 3]);
    controller.replaceAll();
    expect(text()).toBe('bXb X');
  });

  test('a match on part of a character is found and stepped to, but not replaced', async ({ expect }) => {
    const { controller, text, selection } = await open('\uFB03 f');
    controller.setOptions({ search: 'f' });
    controller.setOptions({ replace: 'X' });
    expect(controller.status.count).toBe(2);
    expect(selection()).toEqual([0, 1]);
    controller.replace();
    expect(text()).toBe('\uFB03 f');
    expect(selection()).toEqual([2, 3]);
    controller.replaceAll();
    expect(text()).toBe('\uFB03 X');
  });

  test('the keys leave the selection alone when every match is empty', async ({ expect }) => {
    const { view, controller, selection } = await open('xxxx', 1);
    controller.setOptions({ search: '\\s*', regexp: true });
    expect(controller.status.count).toBe(0);
    for (const shiftKey of [false, true]) {
      expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F3', shiftKey }), 'editor')).toBe(true);
      expect(selection()).toEqual([1, 1]);
    }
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

  test('matches over several lines, and between characters, are found and replaced', async ({ expect }) => {
    const { controller, text, selection } = await open('xx aa\nb');
    controller.setOptions({ search: '\\s*', regexp: true });
    controller.setOptions({ replace: '-' });
    expect(controller.status.count).toBe(2);
    expect(selection()).toEqual([2, 3]);
    controller.previous();
    expect(selection()).toEqual([5, 6]);
    controller.replaceAll();
    expect(text()).toBe('xx-aa-b');
  });

  test('replaces the selected match and selects the next, going round', async ({ expect }) => {
    const { controller, text, selection } = await open('aa b a', 4);
    controller.setOptions({ search: 'a' });
    controller.setOptions({ replace: 'xyz' });
    expect(selection()).toEqual([5, 6]);
    controller.replace();
    expect(text()).toBe('aa b xyz');
    expect(selection()).toEqual([0, 1]);
    controller.replace();
    expect(text()).toBe('xyza b xyz');
    expect(selection()).toEqual([3, 4]);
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
