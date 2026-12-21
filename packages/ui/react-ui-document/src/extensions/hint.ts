//
// Copyright 2026 DXOS.org
//

import { Leaf, Node, type Plot } from 'wordgard/doc';
import { Decoration, Widget, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

import { log } from '@dxos/log';
import { type MaybePromise } from '@dxos/util';

import { keyHandler } from './keys.ts';

/** Text, or an element built each time the hint is drawn (e.g. key caps). */
export type LineHintContent = string | (() => HTMLElement);

/** Text that Tab inserts at the caret, drawn as ghost text with a Tab key (e.g. a suggested prompt). */
export type LineHintCompletion = { completion: string };

/** Where the caret rests: the document and the caret's position in it. */
export type LineHintContext = {
  doc: Plot.Doc;
  pos: number;
};

export type LineHintOptions = {
  /**
   * The hint for an empty line, or undefined for none; may resolve later (e.g. a model's suggestion). A completion
   * invites Tab to insert it; other content is only a hint.
   */
  getHint: (context: LineHintContext) => MaybePromise<LineHintContent | LineHintCompletion | undefined>;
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

type Hint = { pos: number; content: LineHintContent; completion?: string };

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

const hintWidget = Widget.define<{ content: LineHintContent; completion: boolean }>({
  render: ({ content, completion }) => {
    const hint = document.createElement('span');
    hint.className = 'wg-line-hint';
    hint.setAttribute('aria-hidden', 'true');
    hint.append(typeof content === 'string' ? content : content());
    if (completion) {
      const key = document.createElement('kbd');
      key.textContent = 'Tab';
      hint.append(key);
    }
    return hint;
  },
  // Only text is known to draw the same; a builder may draw differently each time.
  eq: (a, b) => typeof a.content === 'string' && a.content === b.content && a.completion === b.completion,
});

/** Inserts the hint's completion; Tab does its usual work when there is none. */
const acceptCompletion = (editor: Wordgard): boolean => {
  const hint = editor.state.field(hintField);
  // A hint shown before the editor became read-only stays in the field until the caret moves.
  if (!hint?.completion || editor.state.readOnly) {
    return false;
  }

  const { pos, completion } = hint;
  editor.dispatch({
    changes: { from: pos, to: pos, insert: [Leaf.text(completion, editor.state.sel.activeMarks)] },
    selection: { anchor: pos + completion.length },
    userEvent: 'input.complete',
  });
  return true;
};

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
      const result = await getHint({ doc, pos });
      if (
        current === request &&
        result !== undefined &&
        editor.state.doc === doc &&
        matchLineHint(editor.state) === pos
      ) {
        const hint: Hint =
          typeof result === 'object'
            ? { pos, content: result.completion, completion: result.completion }
            : { pos, content: result };
        editor.dispatch({ effects: setHint.of(hint) });
      }
    };

    const schedule = (state: GardState) => {
      cancel();
      if (focusOnly && !editor.hasFocus) {
        // The field keeps its hint across a blur; it is cleared outside the update that reported the blur.
        if (state.field(hintField) !== undefined) {
          queueMicrotask(() => editor.dispatch({ effects: setHint.of(undefined) }));
        }
        return;
      }

      const pos = matchLineHint(state);
      if (pos !== undefined) {
        timeout = setTimeout(() => {
          timeout = undefined;
          if (matchLineHint(editor.state) === pos) {
            // A hint is optional, so a failed provider leaves none; the next rest on an empty line asks again.
            show(pos).catch((error) => log.warn('line hint failed', { error }));
          }
        }, delay);
      }
    };

    return {
      update: (update) => {
        if (update.docChanged || update.selectionSet || update.focusChanged) {
          schedule(update.state);
        }
      },
      // A reconfigured editor replaces this plugin while the caret may already rest on an empty line.
      connect: () => schedule(editor.state),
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
        hint
          ? [
              [
                Decoration.Point.widget(hintWidget.of({ content: hint.content, completion: !!hint.completion }), {
                  side: 1,
                }),
                hint.pos,
              ],
            ]
          : [],
      );
    }),
    keyHandler(['Tab'], (_key, editor) => acceptCompletion(editor)),
  ];
};
