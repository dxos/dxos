//
// Copyright 2026 DXOS.org
//

import { Node, type Plot } from 'wordgard/doc';
import { Decoration, Widget, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

import { type MaybePromise } from '@dxos/util';

/** Text, or an element built each time the hint is drawn (e.g. key caps). */
export type LineHintContent = string | (() => HTMLElement);

/** Where the caret rests: the document and the caret's position in it. */
export type LineHintContext = {
  doc: Plot.Doc;
  pos: number;
};

export type LineHintOptions = {
  /** The hint for an empty line, or undefined for none; may resolve later (e.g. a model's suggestion). */
  getHint: (context: LineHintContext) => MaybePromise<LineHintContent | undefined>;
  /** How long the caret must rest before the hint is requested, in ms. Defaults to 1000. */
  delay?: number;
  /** Shows the hint only while the editor has focus. Defaults to true. */
  focusOnly?: boolean;
};

/** The caret position where a hint belongs: an empty textblock that is not code. Undefined while the selection is a range. */
export const matchLineHint = (state: GardState): number | undefined => {
  const { selection, sel } = state;
  if (!selection.empty) {
    return undefined;
  }

  const block = sel.head.textblockParent;
  if (!block || block.node.content.length > 0 || block.node.type.hasRole(Node.Role.Code)) {
    return undefined;
  }

  return sel.head.pos;
};

type Hint = { pos: number; content: LineHintContent };

const setHint = Transaction.Effect.define<Hint | undefined>();

/** The hint drawn now; any edit or caret move clears it until the caret rests again. */
const hintField = GardState.Field.define<Hint | undefined>({
  name: 'lineHint.hint',
  create: () => undefined,
  update: (hint, tr) => {
    const effect = tr.effects.find((effect) => effect.is(setHint));
    if (effect?.is(setHint)) {
      return effect.value;
    }
    return tr.docChanged || tr.selection ? undefined : hint;
  },
});

const hintWidget = Widget.define<LineHintContent>({
  render: (content) => {
    const hint = document.createElement('span');
    hint.className = 'wg-line-hint';
    hint.setAttribute('aria-hidden', 'true');
    hint.append(typeof content === 'string' ? content : content());
    return hint;
  },
  // Only text is known to draw the same; a builder may draw differently each time.
  eq: (a, b) => typeof a === 'string' && a === b,
});

/**
 * A ghost hint at the start of an empty line, after the caret has rested there; the Wordgard counterpart of
 * `ui-editor`'s transient `placeholder`. `getHint` is given the document and decides what to show. The hint is not
 * part of the document.
 */
export const lineHint = ({ getHint, delay = 1_000, focusOnly = true }: LineHintOptions): GardState.Extension => {
  const scheduler = Wordgard.Plugin.define((editor) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    // Bumped on every cancel, so a hint that resolves after the caret moved is dropped.
    let request = 0;
    const cancel = () => {
      clearTimeout(timeout);
      timeout = undefined;
      request++;
    };

    const show = async (pos: number) => {
      const current = ++request;
      const { doc } = editor.state;
      const content = await getHint({ doc, pos });
      if (
        current === request &&
        content !== undefined &&
        editor.state.doc === doc &&
        matchLineHint(editor.state) === pos
      ) {
        editor.dispatch({ effects: setHint.of({ pos, content }) });
      }
    };

    return {
      update: (update) => {
        if (!update.docChanged && !update.selectionSet && !update.focusChanged) {
          return;
        }

        cancel();
        if (focusOnly && !editor.hasFocus) {
          // The field keeps its hint across a blur; it is cleared outside the update that reported the blur.
          if (update.state.field(hintField) !== undefined) {
            queueMicrotask(() => editor.dispatch({ effects: setHint.of(undefined) }));
          }
          return;
        }

        const pos = matchLineHint(update.state);
        if (pos !== undefined) {
          timeout = setTimeout(() => {
            timeout = undefined;
            if (matchLineHint(editor.state) === pos) {
              void show(pos);
            }
          }, delay);
        }
      },
      disconnect: cancel,
      remove: cancel,
    };
  });

  return [
    hintField,
    scheduler,
    Decoration.Point.source.of((state) => {
      const hint = state.field(hintField);
      // After the caret, so the caret stays at the start of the line.
      return Decoration.Point.set(
        hint ? [[Decoration.Point.widget(hintWidget.of(hint.content), { side: 1 }), hint.pos]] : [],
      );
    }),
  ];
};
