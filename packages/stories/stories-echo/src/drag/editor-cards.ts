//
// Copyright 2026 DXOS.org
//

import { type ChangeSpec, type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

import { type CardData } from './cards.ts';

export const CARD_SCHEME = 'card:';

const LINK = /\[[^\]]*\]\(card:([^)\s]+)\)/g;

/** The text's reference to a card at a position; it can hold several to the same card. */
const findCard = (state: EditorState, id: string, pos: number): { from: number; to: number } | undefined => {
  const match = [...state.doc.toString().matchAll(LINK)].find(({ index, 1: linked }) => linked === id && index === pos);
  return match && { from: match.index, to: match.index + match[0].length };
};

/** The end of the word nearest to a position, so that a card never splits one. */
export const snapToWord = (state: EditorState, pos: number): number => {
  const word = state.wordAt(pos);
  return !word ? pos : pos - word.from < word.to - pos ? word.from : word.to;
};

/** Links to a card, kept apart from the words beside it. */
const insertCard = (state: EditorState, pos: number, { id, title }: CardData): ChangeSpec => {
  const before = state.sliceDoc(Math.max(0, pos - 1), pos);
  const after = state.sliceDoc(pos, pos + 1);
  const link = `[${title}](${CARD_SCHEME}${id})`;
  return { from: pos, insert: `${/\S/.test(before) ? ' ' : ''}${link}${/[\p{L}\p{N}[]/u.test(after) ? ' ' : ''}` };
};

/** Takes the reference at a position out of the text, with one of the two spaces that stood around it. */
export const removeCard = (state: EditorState, id: string, at: number): ChangeSpec | undefined => {
  const range = findCard(state, id, at);
  if (!range) {
    return undefined;
  }
  const spaced = range.from > 0 && state.sliceDoc(range.from - 1, range.from) === ' ';
  return { from: spaced ? range.from - 1 : range.from, to: range.to };
};

/** Adds a reference to a card at a position; one that moves within the text gives the position it leaves in `from`. */
export const placeCard = (view: EditorView, pos: number, card: CardData, from?: number): void => {
  const { state } = view;
  const current = from === undefined ? undefined : findCard(state, card.id, from);
  if (current && pos >= current.from - 1 && pos <= current.to) {
    return;
  }
  const removed = current && removeCard(state, card.id, current.from);
  view.dispatch({ changes: [...(removed ? [removed] : []), insertCard(state, pos, card)], userEvent: 'move.drop' });
};

/** Shows where a dragged card would land, or nothing. */
export const setDropPosition = StateEffect.define<number | undefined>();

class DropCursorWidget extends WidgetType {
  override eq() {
    return true;
  }

  override toDOM(view: EditorView) {
    const element = view.dom.ownerDocument.createElement('span');
    element.className = 'border-s-2 border-focus -me-0.5';
    element.dataset.testid = 'drag.drop-cursor';
    return element;
  }
}

/** CodeMirror's own drop cursor follows every drag, also one that the editor refuses. */
export const dropPosition: Extension = StateField.define<number | undefined>({
  create: () => undefined,
  update: (value, tr) =>
    tr.effects.reduce<number | undefined>(
      (value, effect) => (effect.is(setDropPosition) ? effect.value : value),
      value === undefined ? undefined : tr.changes.mapPos(value),
    ),
  provide: (field) =>
    EditorView.decorations.from(field, (pos) =>
      pos === undefined
        ? Decoration.none
        : Decoration.set(Decoration.widget({ widget: new DropCursorWidget(), side: -1 }).range(pos)),
    ),
});
