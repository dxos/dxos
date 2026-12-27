//
// Copyright 2025 DXOS.org
//

import { EditorSelection, EditorState } from '@codemirror/state';
import { type Command, EditorView } from '@codemirror/view';
import { describe, test } from 'vitest';

import { join } from '../../../util/index.ts';
import { createMarkdownExtensions } from '../../language/markdown/index.ts';
import { blockSelectionField, setBlockSelection } from '../blocks/index.ts';
import {
  deleteItem,
  getItemText,
  indentItemLess,
  indentItemMore,
  isItemLink,
  moveItemDown,
  moveItemUp,
  replaceItemWithLink,
  toggleTask,
} from './commands.ts';
import { outlinerTree } from './tree.ts';

const LINES = [
  '- [ ] 1',
  '- [ ] 2',
  '  - [ ] 2.1',
  '  - [ ] 2.2',
  '    - 2.2.1',
  '    - 2.2.2',
  '    - 2.2.3',
  '  - [ ] 2.3',
  '- [ ] 3',
];

const DOC = join(...LINES);
const extensions = [createMarkdownExtensions(), outlinerTree(), blockSelectionField];

// Line-start offset of the nth (0-based) line.
const lineStart = (doc: string, line: number): number =>
  doc
    .split('\n')
    .slice(0, line)
    .reduce((acc, text) => acc + text.length + 1, 0);

// Runs `command` with the caret on `line` and returns the resulting document. A fresh view per call
// (destroyed after) keeps the cases independent and cancels any pending measure — the source of the
// former flakiness that had this suite gated out of CI.
const run = (doc: string, line: number, command: Command): string => {
  const view = new EditorView({ state: EditorState.create({ doc, extensions }) });
  try {
    view.dispatch({ selection: EditorSelection.cursor(lineStart(doc, line)) });
    command(view);
    return view.state.doc.toString();
  } finally {
    view.destroy();
  }
};

describe('outliner commands', () => {
  test('indent carries the whole subtree with its parent', ({ expect }) => {
    // Indenting item "2" nests it under "1"; its descendants must move with it (not become its peers).
    expect(run(DOC, 1, indentItemMore)).to.eq(
      join(
        '- [ ] 1',
        '  - [ ] 2',
        '    - [ ] 2.1',
        '    - [ ] 2.2',
        '      - 2.2.1',
        '      - 2.2.2',
        '      - 2.2.3',
        '    - [ ] 2.3',
        '- [ ] 3',
      ),
    );
  });

  test('indent is a no-op for the first item (nothing to nest under)', ({ expect }) => {
    expect(run(DOC, 0, indentItemMore)).to.eq(DOC);
  });

  test('unindent carries the whole subtree with its parent', ({ expect }) => {
    // Outdent "2.2" (with 2.2.1–2.2.3) from level 2 to level 1.
    expect(run(DOC, 3, indentItemLess)).to.eq(
      join(
        '- [ ] 1',
        '- [ ] 2',
        '  - [ ] 2.1',
        '- [ ] 2.2',
        '  - 2.2.1',
        '  - 2.2.2',
        '  - 2.2.3',
        '  - [ ] 2.3',
        '- [ ] 3',
      ),
    );
  });

  test('unindent is a no-op at the top level', ({ expect }) => {
    expect(run(DOC, 0, indentItemLess)).to.eq(DOC);
  });

  test('move down swaps the item (with its subtree) past the next sibling', ({ expect }) => {
    // "1" moves below "2" and its whole subtree.
    expect(run(DOC, 0, moveItemDown)).to.eq(join(...LINES.slice(1, 8), LINES[0], LINES[8]));
  });

  test('move up swaps the item past the previous sibling', ({ expect }) => {
    // "3" moves above "2"'s subtree, back under "1".
    expect(run(DOC, 8, moveItemUp)).to.eq(join(LINES[0], LINES[8], ...LINES.slice(1, 8)));
  });

  test('delete removes a leaf item and its separator', ({ expect }) => {
    expect(run(DOC, 2, deleteItem)).to.eq(
      join('- [ ] 1', '- [ ] 2', '  - [ ] 2.2', '    - 2.2.1', '    - 2.2.2', '    - 2.2.3', '  - [ ] 2.3', '- [ ] 3'),
    );
  });

  test('delete removes the whole subtree under the caret item', ({ expect }) => {
    // Caret on "2" (a parent): its descendants 2.1–2.3 go with it.
    expect(run(DOC, 1, deleteItem)).to.eq(join('- [ ] 1', '- [ ] 3'));
  });

  test('delete acts on the block selection, scoped to each selected subtree', ({ expect }) => {
    // Select "2.2" (owns 2.2.1–2.2.3); delete removes the whole subtree, not just its line.
    const view = new EditorView({ state: EditorState.create({ doc: DOC, extensions }) });
    try {
      view.dispatch({ effects: setBlockSelection.of([lineStart(DOC, 3)]) });
      deleteItem(view);
      expect(view.state.doc.toString()).to.eq(join('- [ ] 1', '- [ ] 2', '  - [ ] 2.1', '  - [ ] 2.3', '- [ ] 3'));
      // The selection is cleared after the delete.
      expect(view.state.field(blockSelectionField)).to.have.length(0);
    } finally {
      view.destroy();
    }
  });

  test('toggle turns a bullet into a task and back, preserving indentation', ({ expect }) => {
    const asTask = run(DOC, 4, toggleTask);
    expect(asTask).to.eq(
      join(
        '- [ ] 1',
        '- [ ] 2',
        '  - [ ] 2.1',
        '  - [ ] 2.2',
        '    - [ ] 2.2.1',
        '    - 2.2.2',
        '    - 2.2.3',
        '  - [ ] 2.3',
        '- [ ] 3',
      ),
    );
    // Toggling a task turns it back into a bullet.
    expect(run(DOC, 0, toggleTask)).to.eq(join('- 1', ...LINES.slice(1)));
  });

  test('item text excludes indentation and the marker', ({ expect }) => {
    const view = new EditorView({ state: EditorState.create({ doc: DOC, extensions }) });
    try {
      view.dispatch({ selection: EditorSelection.cursor(lineStart(DOC, 4)) });
      expect(getItemText(view.state)).to.eq('2.2.1');
    } finally {
      view.destroy();
    }
  });

  test('replace with link demotes the task marker and preserves indentation', ({ expect }) => {
    const view = new EditorView({ state: EditorState.create({ doc: DOC, extensions }) });
    try {
      view.dispatch({ selection: EditorSelection.cursor(lineStart(DOC, 2)) });
      replaceItemWithLink(view, { label: '2.1', url: 'dxn:echo:@:01ABC' });
      expect(view.state.doc.toString()).to.eq(
        join('- [ ] 1', '- [ ] 2', '  - [2.1](dxn:echo:@:01ABC)', '  - [ ] 2.2', ...LINES.slice(4)),
      );
      // The caret lands after the inserted link.
      expect(view.state.selection.main.head).to.eq(lineStart(view.state.doc.toString(), 3) - 1);
    } finally {
      view.destroy();
    }
  });

  // Converting an item that is already a link would replace it with a link to a NEW object named
  // after the old label, orphaning the first — so the convert action is gated on this predicate.
  test('an item converted to a link is not convertible again', ({ expect }) => {
    const view = new EditorView({ state: EditorState.create({ doc: DOC, extensions }) });
    try {
      view.dispatch({ selection: EditorSelection.cursor(lineStart(DOC, 2)) });
      expect(isItemLink(view.state)).to.be.false;

      replaceItemWithLink(view, { label: '2.1', url: 'dxn:echo:@:01ABC' });
      view.dispatch({ selection: EditorSelection.cursor(lineStart(view.state.doc.toString(), 2)) });
      expect(isItemLink(view.state)).to.be.true;

      // A plain item that merely CONTAINS a link is still convertible.
      const mixed = new EditorView({
        state: EditorState.create({ doc: join('- [ ] see [2.1](dxn:echo:@:01ABC) for detail'), extensions }),
      });
      try {
        mixed.dispatch({ selection: EditorSelection.cursor(0) });
        expect(isItemLink(mixed.state)).to.be.false;
      } finally {
        mixed.destroy();
      }
    } finally {
      view.destroy();
    }
  });

  test('replace with link strips brackets and newlines from the label', ({ expect }) => {
    const doc = join('- [ ] a [b] c');
    const view = new EditorView({ state: EditorState.create({ doc, extensions }) });
    try {
      view.dispatch({ selection: EditorSelection.cursor(0) });
      replaceItemWithLink(view, { label: 'a [b]\n  c ', url: 'dxn:echo:@:01ABC' });
      expect(view.state.doc.toString()).to.eq('- [a b c](dxn:echo:@:01ABC)');
    } finally {
      view.destroy();
    }
  });
});

describe('isItemLink', () => {
  test('an escaped bracket stays in the label', ({ expect }) => {
    const state = EditorState.create({ doc: '- [a \\[b\\]](echo:///1)', extensions, selection: { anchor: 3 } });
    expect(isItemLink(state)).toBe(true);
  });
});
