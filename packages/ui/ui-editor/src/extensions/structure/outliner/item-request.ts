//
// Copyright 2026 DXOS.org
//

import { completionStatus } from '@codemirror/autocomplete';
import { EditorSelection, type EditorState, type Extension, Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType, keymap } from '@codemirror/view';

import { log } from '@dxos/log';
import { Domino } from '@dxos/ui';

import { Cursor, mentionPattern } from '../../../util/index.ts';
import { type Item, treeFacet } from './tree.ts';

/** An item that asks something of whoever it mentions, e.g. `@Kai find the task about pricing`. */
export type ItemRequest = {
  text: string;
  /**
   * Cursors on the text's first and last characters, as `first:last`, which stay with them through later edits. Not on
   * the character after the text, as what the author writes next would then be part of it.
   */
  anchor: string;
};

export type ItemRequestsOptions = {
  /** Who an item can ask. */
  names: readonly string[];
  /** The item shows as pending until this settles, and is not asked again meanwhile. */
  onRequest: (request: ItemRequest) => Promise<void>;
  /** Shown after the current item while Enter would send it. */
  hint?: string;
  /** Shown after an item whose request is being answered. */
  pending?: string;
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

/** The item's own text, without the trailing space that completing a name leaves. */
const getRequest = (state: EditorState, item: Item, names: readonly string[]): ItemRequest | undefined => {
  const { from, to } = item.contentRange;
  const text = state.doc.sliceString(from, to).trimEnd();
  // A name on its own asks nothing.
  const rest = text.replace(mentionPattern(names, { strict: true }), '');
  if (rest === text || rest.trim().length === 0) {
    return undefined;
  }

  const { toCursor } = state.facet(Cursor.converter);
  return { text, anchor: `${toCursor(from)}:${toCursor(from + text.length - 1)}` };
};

const isPending = (state: EditorState, { contentRange: { from, to } }: Item): boolean =>
  state.field(pendingField).some(({ pos }) => pos >= from && pos <= to);

class NoteWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly busy: boolean,
  ) {
    super();
  }

  override eq(other: this) {
    return this.text === other.text && this.busy === other.busy;
  }

  override toDOM() {
    return Domino.of('span')
      .classNames(this.busy ? 'ps-2 text-fg-subtle animate-pulse' : 'ps-2 text-fg-subtle')
      .attributes(this.busy ? { role: 'status' } : { 'aria-hidden': 'true' })
      .text(this.text).root;
  }
}

/**
 * Enter on an item that mentions one of `names` sends the item as a request and moves on to a new item below, so the
 * author keeps writing while the item waits for its answer. Pair with `mention` and `mentionPills`, which complete and
 * draw the names.
 */
export const itemRequests = ({ names, onRequest, hint, pending }: ItemRequestsOptions): Extension => {
  let nextId = 0;

  const getNotes = (state: EditorState): DecorationSet => {
    const tree = state.facet(treeFacet);
    const notes = new Map<number, NoteWidget>();
    const current = tree.find(state.selection.main.head);
    if (hint && current && !isPending(state, current) && getRequest(state, current, names)) {
      notes.set(current.contentRange.to, new NoteWidget(hint, false));
    }
    if (pending) {
      for (const { pos } of state.field(pendingField)) {
        const item = tree.find(pos);
        if (item) {
          notes.set(item.contentRange.to, new NoteWidget(pending, true));
        }
      }
    }
    return Decoration.set(
      [...notes].map(([pos, widget]) => Decoration.widget({ widget, side: 1 }).range(pos)),
      true,
    );
  };

  return [
    pendingField,
    EditorView.decorations.compute([pendingField, treeFacet, 'selection', 'doc'], getNotes),
    // Above the markdown keymap, whose own Enter continues the list.
    Prec.highest(
      keymap.of([
        {
          key: 'Enter',
          run: (view) => {
            // Enter picks a name from an open completion list.
            if (completionStatus(view.state) === 'active') {
              return false;
            }
            const item = view.state.facet(treeFacet).find(view.state.selection.main.head);
            const request = item && !isPending(view.state, item) && getRequest(view.state, item, names);
            if (!item || !request) {
              return false;
            }

            const id = nextId++;
            // The default Enter then continues the list below the request rather than splitting it at the caret.
            view.dispatch({
              selection: EditorSelection.cursor(item.contentRange.to),
              effects: addPending.of({ id, pos: item.contentRange.from + 1 }),
            });
            onRequest(request)
              .catch((error) => log.catch(error))
              .finally(() => view.dispatch({ effects: removePending.of(id) }));
            return false;
          },
        },
      ]),
    ),
  ];
};
