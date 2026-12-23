//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import * as Schema from 'effect/Schema';
import { Decoration, Widget, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

import { type Doc } from '@dxos/echo-doc';
import { type Messenger } from '@dxos/protocols';
import * as Awareness from '@dxos/protocols/Awareness';
import { getDeep } from '@dxos/util';

import { indexToPosition, positionToIndex } from '../../model/index.ts';

/** A caret as Automerge cursors, the same value the CodeMirror editor shares. */
const Position = Schema.Struct({
  anchor: Schema.optional(Schema.String),
  head: Schema.optional(Schema.String),
});

type Position = Schema.Schema.Type<typeof Position>;

/** A remote caret resolved to editor positions. */
type Caret = {
  peerId: string;
  name: string;
  color: string;
  anchor: number;
  head: number;
};

const setCarets = Transaction.Effect.define<Caret[]>();

const caretField = GardState.Field.define<Caret[]>({
  name: 'awareness.carets',
  create: () => [],
  update: (carets, tr) => {
    const effect = tr.effects.find((effect) => effect.is(setCarets));
    if (effect?.is(setCarets)) {
      return effect.value;
    }
    return tr.docChanged
      ? carets.map((caret) => ({
          ...caret,
          anchor: tr.changes.mapPos(caret.anchor),
          head: tr.changes.mapPos(caret.head),
        }))
      : carets;
  },
});

const caretWidget = Widget.define<{ name: string; color: string }>({
  render: ({ name, color }) => {
    const caret = document.createElement('span');
    caret.className = 'wg-collab-caret';
    caret.style.borderColor = color;
    const label = document.createElement('span');
    label.className = 'wg-collab-label';
    label.style.backgroundColor = color;
    label.textContent = name;
    caret.appendChild(label);
    return caret;
  },
  eq: (a, b) => a.name === b.name && a.color === b.color,
});

const decorations = [
  Decoration.Point.source.of((state) =>
    Decoration.Point.set(
      state
        .field(caretField)
        .map((caret): [Decoration.Point, number] => [
          Decoration.Point.widget(caretWidget.of({ name: caret.name, color: caret.color }), { side: 1 }),
          caret.head,
        ])
        .sort(([, a], [, b]) => a - b),
    ),
  ),
  Decoration.Range.source.of((state) =>
    Decoration.Range.set(
      state
        .field(caretField)
        .filter((caret) => caret.anchor !== caret.head)
        .map((caret): [Decoration.Range, number, number] => [
          Decoration.Range.wrapper('span', {
            attributes: {
              class: 'wg-collab-selection',
              style: `background-color: color-mix(in srgb, ${caret.color} 30%, transparent)`,
            },
          }),
          Math.min(caret.anchor, caret.head),
          Math.max(caret.anchor, caret.head),
        ])
        .sort(([, a], [, b]) => a - b),
    ),
  ),
];

/** Automerge cursors name the character after the caret; the end of the text has none. */
const toCursor = (accessor: Doc.Accessor, index: number): string => {
  const doc = accessor.handle.doc();
  const value = getDeep(doc, accessor.path);
  return typeof value === 'string' && index < value.length ? A.getCursor(doc, accessor.path.slice(), index) : 'end';
};

const fromCursor = (accessor: Doc.Accessor, cursor: string): number | undefined => {
  const doc = accessor.handle.doc();
  const value = getDeep(doc, accessor.path);
  if (typeof value !== 'string') {
    return undefined;
  }
  if (cursor === 'end') {
    return value.length;
  }
  try {
    return A.getCursorPosition(doc, accessor.path.slice(), cursor);
  } catch {
    // The cursor names a character from a change this peer has not received yet.
    return undefined;
  }
};

export type AwarenessProps = {
  /** The rich-text field the editor is bound to (see `automerge`); carets are cursors into it. */
  accessor: Doc.Accessor;
  messenger: Messenger;
  /** See `Awareness.channelId`. */
  channel: string;
  peer: Awareness.Peer;
};

/**
 * Shares the local caret and selection, and shows the other peers', over a space gossip channel.
 */
class RemoteCarets implements Wordgard.Plugin.Value {
  readonly #editor: Wordgard;
  readonly #accessor: Doc.Accessor;
  readonly #channel: Awareness.Channel<Position>;
  #unsubscribe?: () => void;
  #last?: { anchor: number; head: number };
  #scheduled = false;

  constructor(editor: Wordgard, { accessor, messenger, channel, peer }: AwarenessProps) {
    this.#editor = editor;
    this.#accessor = accessor;
    this.#channel = new Awareness.Channel({ messenger, channel, peer, schema: Position });
  }

  connect(): void {
    this.#unsubscribe = this.#channel.changed.on(() => this.#schedule());
    this.#channel.open();
  }

  disconnect(): void {
    this.#channel.close();
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
  }

  update(update: Wordgard.Update): void {
    const remote = update.transactions.some((tr) => tr.annotation(Transaction.remote));
    const moved =
      update.focusChanged ||
      update.transactions.some(
        (tr) => (tr.docChanged || tr.selection !== undefined) && !tr.annotation(Transaction.remote),
      );
    if (remote) {
      // A full replacement cannot be mapped precisely; resolve the carets against the new document.
      this.#schedule();
    }
    if (moved || update.selectionSet) {
      // Deferred until the binding has written the local edit, so the cursors name characters that exist.
      queueMicrotask(() => this.#publish(moved));
    }
  }

  #publish(moved: boolean): void {
    const { state } = this.#editor;
    const selection = this.#editor.hasFocus ? state.selection : undefined;
    if (selection?.anchor === this.#last?.anchor && selection?.head === this.#last?.head && !moved) {
      return;
    }

    this.#last = selection ? { anchor: selection.anchor, head: selection.head } : undefined;
    this.#channel.update(
      selection
        ? {
            anchor: toCursor(this.#accessor, positionToIndex(state.doc, selection.anchor)),
            head: toCursor(this.#accessor, positionToIndex(state.doc, selection.head)),
          }
        : undefined,
      { moved },
    );
  }

  #schedule(): void {
    if (!this.#scheduled) {
      this.#scheduled = true;
      // Deferred: the channel and the binding both notify while the editor may be mid-update.
      queueMicrotask(() => {
        this.#scheduled = false;
        this.#render();
      });
    }
  }

  #render(): void {
    const { doc } = this.#editor.state;
    const sessions = Awareness.latestPerPeer(this.#channel.getSessions(), {
      prefer: ({ value }) => !!value?.anchor && !!value?.head,
    });
    const carets = sessions.flatMap(({ peerId, info, value }): Caret[] => {
      const anchor = value?.anchor !== undefined ? fromCursor(this.#accessor, value.anchor) : undefined;
      const head = value?.head !== undefined ? fromCursor(this.#accessor, value.head) : undefined;
      if (anchor === undefined || head === undefined) {
        return [];
      }
      return [
        {
          peerId,
          name: info.displayName,
          // Follows the document's color scheme, as the theme tokens do.
          color: `light-dark(${info.lightColor}, ${info.darkColor})`,
          anchor: indexToPosition(doc, anchor),
          head: indexToPosition(doc, head),
        },
      ];
    });

    const current = this.#editor.state.field(caretField);
    if (JSON.stringify(current) !== JSON.stringify(carets)) {
      this.#editor.dispatch({ effects: setCarets.of(carets) });
    }
  }
}

/** Remote carets and selections for an editor bound to an Automerge field with `automerge`. */
export const awareness = (props: AwarenessProps): GardState.Extension => [
  caretField.extension,
  decorations,
  Wordgard.Plugin.define((editor) => new RemoteCarets(editor, props)).extension,
];
