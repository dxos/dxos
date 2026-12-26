//
// Copyright 2026 DXOS.org
//

import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

/** The lines an item takes in a text, both counted from one. */
export type ItemLines = { id: string; first: number; last: number };

/** Marks the lines of an item as selected, or none. */
export const setSelectedItem = StateEffect.define<string | undefined>();

const selectedLine = Decoration.line({
  class: 'border-s-2 border-focus ps-2! -ms-2.5',
  attributes: { 'data-selected': '' },
});

type EditorItemsOptions = { items: readonly ItemLines[]; onSelect: (id: string) => void };

/** Where an item's lines start, to scroll to. */
export const itemStart = (state: EditorState, items: readonly ItemLines[], id: string | undefined) => {
  const item = items.find((item) => item.id === id);
  return item && state.doc.line(item.first).from;
};

/** Makes runs of lines in a read-only text the items of a selection. */
export const editorItems = ({ items, onSelect }: EditorItemsOptions): Extension => [
  StateField.define<string | undefined>({
    create: () => undefined,
    update: (value, tr) =>
      tr.effects.reduce((value, effect) => (effect.is(setSelectedItem) ? effect.value : value), value),
    provide: (field) =>
      EditorView.decorations.compute([field], (state) => {
        const item = items.find(({ id }) => id === state.field(field));
        if (!item) {
          return Decoration.none;
        }
        const lines = Array.from({ length: item.last - item.first + 1 }, (_, index) => item.first + index);
        return Decoration.set(lines.map((line) => selectedLine.range(state.doc.line(line).from)));
      }),
  }),
  EditorView.domEventHandlers({
    click: ({ clientX: x, clientY: y }, view) => {
      const { number } = view.state.doc.lineAt(view.posAtCoords({ x, y }, false));
      const item = items.find(({ first, last }) => number >= first && number <= last);
      if (item) {
        onSelect(item.id);
      }
    },
  }),
];
