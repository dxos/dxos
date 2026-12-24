//
// Copyright 2026 DXOS.org
//

import { Leaf, Node } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { type GardState } from 'wordgard/state';

import { keyHandler } from './keys.ts';

/** The trigger typed before the caret and the query typed after it, e.g. `@ali`. */
export type SuggestionRequest = {
  trigger: string;
  query: string;
  /** The range of the trigger and its query, which a chosen suggestion replaces. */
  from: number;
  to: number;
  /** Viewport rect to anchor the suggestion list at. */
  anchor: DOMRect;
};

/** A key the open suggestion list handles instead of the editor. */
export type SuggestionKey = 'up' | 'down' | 'select' | 'cancel';

export type SuggestionsOptions = {
  /** Characters that open the list when typed at the start of a word, e.g. `/` and `@`. */
  triggers: readonly string[];
  /** Called with the current request, or `undefined` when the list closes. */
  onChange: (request: SuggestionRequest | undefined, editor: Wordgard) => void;
  /** Called for navigation keys while the list is open; returns false to let the editor handle the key. */
  onKey: (key: SuggestionKey, editor: Wordgard) => boolean;
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The trigger and query ending at the caret, when the caret is in plain text. */
export const matchSuggestion = (
  state: GardState,
  triggers: readonly string[],
): Omit<SuggestionRequest, 'anchor'> | undefined => {
  const { selection, sel } = state;
  if (!selection.empty || triggers.length === 0) {
    return undefined;
  }

  const { head } = sel;
  const block = head.textblockParent;
  if (!block || block.node.type.hasRole(Node.Role.Code)) {
    return undefined;
  }

  // Only the text run before the caret: a trigger is typed as plain text, so its query is in the same run.
  const before = head.nodeBefore;
  const text = before?.is(Leaf.Text) ? before.param : '';
  const pattern = new RegExp(`(?:^|\\s)(${triggers.map(escape).join('|')})(\\S*)$`);
  const match = pattern.exec(text);
  if (!match) {
    return undefined;
  }

  const [, trigger, query] = match;
  const length = trigger.length + query.length;
  // A match at the start of a run that follows other inline content (a chip, an image) is not at a word start.
  const runStart = head.pos - text.length;
  const from = head.pos - length;
  // Inside a run `index` is the run's own; at its end it is the node after the run.
  const runIndex = head.inText ? head.index : head.index - 1;
  if (from === runStart && runStart > block.start && !isWordBreak(head.parent.node.content[runIndex - 1])) {
    return undefined;
  }

  return { trigger, query, from, to: head.pos };
};

/** Whether inline content before a text run ends a word, as a hard break does. */
const isWordBreak = (node: Node | undefined) => !node || (node.is(Leaf.Text) && /\s$/.test(node.param));

type SuggestionState = {
  /** The start of a list closed with Escape: it stays closed while the trigger there is edited. */
  dismissed?: number;
  open: boolean;
};

export type Suggestions = {
  extension: GardState.Extension;
  /** Closes the list as Escape does, for a host that closes it itself (e.g., its popover's own Escape or outside click). */
  dismiss: (editor: Wordgard) => void;
};

/**
 * Suggestion lists opened by a trigger character, as `react-ui-editor`'s `/` and `@` menus: the host renders the
 * list for each request (see `SuggestionPopover`) and replaces the request's range with the chosen item.
 */
export const suggestions = ({ triggers, onChange, onKey }: SuggestionsOptions): Suggestions => {
  const states = new WeakMap<Wordgard, SuggestionState>();
  const getState = (editor: Wordgard) => {
    let state = states.get(editor);
    if (!state) {
      state = { open: false };
      states.set(editor, state);
    }
    return state;
  };

  /** Opens on local typing only, so a peer's edit or a moved caret does not open a list; once open, it follows the caret. */
  const update = (editor: Wordgard, typed: boolean) => {
    const state = getState(editor);
    const match = editor.state.readOnly ? undefined : matchSuggestion(editor.state, triggers);
    if (!match || match.from !== state.dismissed) {
      state.dismissed = undefined;
    }
    if (match && state.dismissed === undefined && (state.open || typed)) {
      state.open = true;
      onChange({ ...match, anchor: editor.coordsAtPos(match.from) }, editor);
    } else if (state.open) {
      state.open = false;
      onChange(undefined, editor);
    }
  };

  const dismiss = (editor: Wordgard) => {
    const state = getState(editor);
    state.dismissed = matchSuggestion(editor.state, triggers)?.from;
    if (state.open) {
      state.open = false;
      onChange(undefined, editor);
    }
  };

  const actions: Record<string, SuggestionKey> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    Enter: 'select',
    Tab: 'select',
    Escape: 'cancel',
  };

  const handleKey = (key: string, editor: Wordgard) => {
    const action = actions[key];
    if (!getState(editor).open || !onKey(action, editor)) {
      return false;
    }
    if (action === 'cancel') {
      dismiss(editor);
    }
    return true;
  };

  return {
    dismiss,
    extension: [
      Wordgard.updateListener.of((editorUpdate) => {
        if (editorUpdate.docChanged || editorUpdate.selectionSet) {
          const typed = editorUpdate.transactions.some((transaction) => transaction.isUserEvent('input.type'));
          update(editorUpdate.editor, typed);
        } else if (editorUpdate.focusChanged && !editorUpdate.editor.hasFocus) {
          dismiss(editorUpdate.editor);
        }
      }),
      keyHandler(Object.keys(actions), handleKey),
    ],
  };
};

/** Replaces the request's range (the trigger and its query) with text or nodes, and puts the caret after them. */
export const applySuggestion = (
  editor: Wordgard,
  { from, to }: Pick<SuggestionRequest, 'from' | 'to'>,
  insert: string | readonly Node[],
) => {
  const nodes = typeof insert === 'string' ? (insert ? [Leaf.text(insert, editor.state.sel.activeMarks)] : []) : insert;
  const length = nodes.reduce((sum, node) => sum + node.length, 0);
  editor.dispatch({
    changes: { from, to, insert: nodes },
    selection: { anchor: from + length },
    userEvent: 'input.complete',
  });
  editor.focus();
};
