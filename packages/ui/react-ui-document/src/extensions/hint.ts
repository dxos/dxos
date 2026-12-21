//
// Copyright 2026 DXOS.org
//

import { Node } from 'wordgard/doc';
import { Decoration, Widget, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

/** Text, or an element built each time the hint is drawn (e.g. key caps). */
export type LineHintContent = string | (() => HTMLElement);

export type LineHintOptions = {
  content: LineHintContent;
  /** How long the caret must rest before the hint shows, in ms. Defaults to 1000. */
  delay?: number;
  /** Shows the hint only while the editor has focus. Defaults to true. */
  focusOnly?: boolean;
  /** Requires an empty block above the caret's, i.e. the start of a new section. Defaults to true. */
  blankLineAbove?: boolean;
};

/**
 * The caret position where the hint belongs: an empty textblock (not code), optionally below another empty one.
 * Undefined while the selection is a range.
 */
export const matchLineHint = (state: GardState, { blankLineAbove = true } = {}): number | undefined => {
  const { selection, sel } = state;
  if (!selection.empty) {
    return undefined;
  }

  const block = sel.head.textblockParent;
  if (!block || block.node.content.length > 0 || block.node.type.hasRole(Node.Role.Code)) {
    return undefined;
  }

  if (blankLineAbove) {
    const above = block.previousSibling;
    if (!above || !above.isPlot || !above.isTextblock || above.content.length > 0) {
      return undefined;
    }
  }

  return sel.head.pos;
};

const setHint = Transaction.Effect.define<number | undefined>();

/** Where the hint is drawn; any edit or caret move clears it until the caret rests again. */
const hintField = GardState.Field.define<number | undefined>({
  name: 'lineHint.pos',
  create: () => undefined,
  update: (pos, tr) => {
    const effect = tr.effects.find((effect) => effect.is(setHint));
    if (effect?.is(setHint)) {
      return effect.value;
    }
    return tr.docChanged || tr.selection ? undefined : pos;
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
 * A ghost hint at the start of an empty line, after the caret has rested there (e.g. "Press / for commands"); the
 * Wordgard counterpart of `ui-editor`'s transient `placeholder`. It is not part of the document.
 */
export const lineHint = ({
  content,
  delay = 1_000,
  focusOnly = true,
  blankLineAbove = true,
}: LineHintOptions): GardState.Extension => {
  const scheduler = Wordgard.Plugin.define((editor) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      clearTimeout(timeout);
      timeout = undefined;
    };

    return {
      update: (update) => {
        if (!update.docChanged && !update.selectionSet && !update.focusChanged) {
          return;
        }

        cancel();
        const focused = !focusOnly || editor.hasFocus;
        if (!focused) {
          // The field keeps its position across a blur; it is cleared outside the update that reported the blur.
          if (update.state.field(hintField) !== undefined) {
            queueMicrotask(() => editor.dispatch({ effects: setHint.of(undefined) }));
          }
          return;
        }

        const pos = matchLineHint(update.state, { blankLineAbove });
        if (pos !== undefined) {
          timeout = setTimeout(() => {
            timeout = undefined;
            if (matchLineHint(editor.state, { blankLineAbove }) === pos) {
              editor.dispatch({ effects: setHint.of(pos) });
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
      const pos = state.field(hintField);
      // After the caret, so it stays at the start of the line.
      return Decoration.Point.set(
        pos === undefined ? [] : [[Decoration.Point.widget(hintWidget.of(content), { side: 1 }), pos]],
      );
    }),
  ];
};
