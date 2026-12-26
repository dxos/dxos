//
// Copyright 2026 DXOS.org
//

import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';

import { log } from '@dxos/log';
import { Domino } from '@dxos/ui';

import { Cursor } from '../../../util/index.ts';
import { getActionScope } from './commands.ts';
import { type Item, treeFacet } from './tree.ts';

/** An item handed to someone else to work on. */
export type ItemRequest = {
  text: string;
  /**
   * Cursors on the text's first and last characters, as `first:last`, which stay with them through later edits. Not on
   * the character after the text, as what the author writes next would then be part of it.
   */
  anchor: string;
};

export type ItemRequestsOptions = {
  /** Shown after an item whose request is being answered. */
  pending: string;
};

/** `pos` is just after the item's first character: text inserted before the item moves it, and a replacement of the item keeps it. */
type Pending = { id: number; pos: number };

const addPending = StateEffect.define<Pending>({
  map: ({ id, pos }, changes) => ({ id, pos: changes.mapPos(pos) }),
});
const removePending = StateEffect.define<number>();

/** Where the requests in progress are; a position follows its item through edits. */
const pendingField = StateField.define<readonly Pending[]>({
  create: () => [],
  update: (value, tr) => {
    let next = tr.docChanged ? value.map(({ id, pos }) => ({ id, pos: tr.changes.mapPos(pos) })) : value;
    for (const effect of tr.effects) {
      if (effect.is(addPending)) {
        next = [...next, effect.value];
      } else if (effect.is(removePending)) {
        next = next.filter(({ id }) => id !== effect.value);
      }
    }
    return next;
  },
});

const getRequest = (state: EditorState, item: Item): ItemRequest | undefined => {
  const { from, to } = item.contentRange;
  const text = state.doc.sliceString(from, to).trimEnd();
  // A single character has no two ends for the anchor to name.
  if (text.length < 2) {
    return undefined;
  }

  const { toCursor } = state.facet(Cursor.converter);
  return { text, anchor: `${toCursor(from)}:${toCursor(from + text.length - 1)}` };
};

const isPending = (state: EditorState, { contentRange: { from, to } }: Item): boolean =>
  state.field(pendingField).some(({ pos }) => pos >= from && pos <= to);

class PendingWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }

  override eq(other: this) {
    return this.text === other.text;
  }

  override toDOM() {
    return Domino.of('span')
      .classNames('ps-2 text-fg-subtle animate-pulse')
      .attributes({ role: 'status' })
      .text(this.text).root;
  }
}

/** Shows which items wait for the answer to a request made with {@link requestItem}. */
export const itemRequests = ({ pending }: ItemRequestsOptions): Extension => {
  const widget = new PendingWidget(pending);
  const getNotes = (state: EditorState): DecorationSet => {
    const tree = state.facet(treeFacet);
    const ends = new Set(state.field(pendingField).flatMap(({ pos }) => tree.find(pos)?.contentRange.to ?? []));
    return Decoration.set(
      [...ends].map((pos) => Decoration.widget({ widget, side: 1 }).range(pos)),
      true,
    );
  };

  return [pendingField, EditorView.decorations.compute([pendingField, treeFacet, 'doc'], getNotes)];
};

let nextId = 0;

/**
 * Sends the action scope's first item as a request; the item shows as pending until `onRequest` settles, and is not
 * sent again meanwhile. Returns whether it was sent: an item with nothing in it is not. Needs {@link itemRequests}.
 */
export const requestItem = (view: EditorView, onRequest: (request: ItemRequest) => Promise<void>): boolean => {
  const [item] = getActionScope(view.state);
  const request = item && !isPending(view.state, item) && getRequest(view.state, item);
  if (!item || !request) {
    return false;
  }

  const id = nextId++;
  view.dispatch({ effects: addPending.of({ id, pos: item.contentRange.from + 1 }) });
  onRequest(request)
    .catch((error) => log.catch(error))
    .finally(() => view.dispatch({ effects: removePending.of(id) }));
  return true;
};
