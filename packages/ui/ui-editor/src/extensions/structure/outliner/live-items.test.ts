//
// Copyright 2026 DXOS.org
//

import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { join } from '../../../util/index.ts';
import { createMarkdownExtensions } from '../../language/markdown/index.ts';
import { type ObjectLinkWatcher } from '../../widgets/object-links.ts';
import { indentItemMore } from './commands.ts';
import { getDropIndent, moveBlocks } from './dnd.ts';
import { type LiveItem, type LiveItemsSource, liveItems } from './live-items.ts';
import { outliner } from './outliner.ts';

const VIEW = 'echo:///view';
const DOC = join('- [ ] Plan', `- [Open tasks](${VIEW})`, '- [ ] Next');

/** A source that answers for the view's link alone, and records who is listening. */
const createSource = () => {
  const listeners = new Map<string, (items: readonly LiveItem[]) => void>();
  const source: LiveItemsSource = (url, onChange) => {
    if (url !== VIEW) {
      return () => {};
    }
    listeners.set(url, onChange);
    return () => listeners.delete(url);
  };
  return { source, listeners, emit: (items: LiveItem[]) => listeners.get(VIEW)?.(items) };
};

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

const setup = (doc = DOC, watch?: ObjectLinkWatcher) => {
  const live = createSource();
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        createMarkdownExtensions(),
        outliner(),
        liveItems({ source: live.source, watch, empty: 'No results' }),
      ],
    }),
    parent: document.body,
  });
  onTestFinished(() => view.destroy());
  const rows = () => [...view.dom.querySelectorAll('.cm-live-item')].map((row) => row.textContent);
  return { ...live, view, rows };
};

const ROWS = [
  { label: 'One', url: 'echo:///1' },
  { label: 'Two', url: 'echo:///2' },
];

describe('liveItems', () => {
  test('shows the rows a link stands for, outside the document', async ({ expect }) => {
    const { view, emit, rows } = setup();
    expect(rows()).toEqual([]);

    emit(ROWS);
    await flush();
    expect(rows()).toEqual(['One', 'Two']);
    expect(view.state.doc.toString()).toBe(DOC);

    emit([]);
    await flush();
    expect(rows()).toEqual(['No results']);
  });

  test('stops following a link that is removed', async ({ expect }) => {
    const { view, emit, rows, listeners } = setup();
    emit(ROWS);
    await flush();

    const line = view.state.doc.line(2);
    view.dispatch({ changes: { from: line.from, to: line.to + 1 } });
    await flush();
    expect(listeners.size).toBe(0);
    expect(rows()).toEqual([]);
  });

  test('takes no authored children', async ({ expect }) => {
    const { view, emit } = setup();
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) });
    emit(ROWS);
    await flush();
    indentItemMore(view);
    expect(view.state.doc.toString()).toBe(DOC);
  });

  test('stops following its rows after an item added below the view redrew them', async ({ expect }) => {
    const watching = new Set<string>();
    const { view, emit } = setup(DOC, (url) => {
      watching.add(url);
      return () => watching.delete(url);
    });
    emit(ROWS);
    await flush();
    expect(watching.size).toBe(2);

    view.dispatch({ changes: { from: view.state.doc.line(2).to, insert: '\n- [ ] New' } });
    expect(watching.size).toBe(2);
    emit([]);
    await flush();
    expect(watching.size).toBe(0);
  });

  test('a dragged item does not land among children the view already has', async ({ expect }) => {
    const doc = join(`- [Open tasks](${VIEW})`, '  - Old child', '- Next');
    const { view, emit } = setup(doc);
    emit(ROWS);
    await flush();
    expect(getDropIndent(view, [2], 1, -1000)).toBe(null);
    moveBlocks(view, [2], 1);
    expect(view.state.doc.toString()).toBe(doc);
  });

  test('a dragged group lands beside the view, keeping its own nesting', async ({ expect }) => {
    const { view, emit } = setup(join('- Parent', '  - One', '    - Two', `- [Open tasks](${VIEW})`, '- Next'));
    emit(ROWS);
    await flush();
    moveBlocks(view, [1, 2], 4);
    expect(view.state.doc.toString()).toBe(join('- Parent', `- [Open tasks](${VIEW})`, '- One', '  - Two', '- Next'));
  });

  test('a link with no rows still takes children', ({ expect }) => {
    const { view } = setup();
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) });
    indentItemMore(view);
    expect(view.state.doc.line(3).text).toBe('  - [ ] Next');
  });
});
