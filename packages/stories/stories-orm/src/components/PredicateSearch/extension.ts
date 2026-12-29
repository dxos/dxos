//
// Copyright 2026 DXOS.org
//

import {
  type Completion,
  type CompletionContext,
  type CompletionResult,
  acceptCompletion,
  autocompletion,
  completionStatus,
  moveCompletionSelection,
  selectedCompletion,
  startCompletion,
} from '@codemirror/autocomplete';
import { type EditorState, type Extension, Prec, type Range, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, keymap } from '@codemirror/view';

import { type PredicateDefinition, completionAt, parseSearch, quoteValue } from './parser.ts';

export type PredicateSearchOptions = {
  predicates: readonly PredicateDefinition[];
  /** How long typing must pause before a value lookup is asked; a lookup may cost a request. */
  debounceMs?: number;
  /** Called with the text when Enter is pressed and no completion is chosen. */
  onSubmit?: (text: string) => void;
};

const NAME_MARK = Decoration.mark({ class: 'text-teal-text' });

const errorMark = (message: string) =>
  Decoration.mark({
    class: 'text-error-text underline decoration-wavy',
    attributes: { 'title': message, 'data-testid': 'search.error' },
  });

/** Marks the names of the predicates, and what the parser reports as wrong. */
const decorate = ({ doc }: EditorState, predicates: readonly PredicateDefinition[]): DecorationSet => {
  const { tokens, errors } = parseSearch(doc.toString(), predicates);
  const marks: Range<Decoration>[] = [];
  for (const token of tokens) {
    if (token.kind === 'predicate' && token.definition) {
      marks.push(NAME_MARK.range(token.from, token.valueFrom));
    }
  }
  for (const { from, to, message } of errors) {
    marks.push(errorMark(message).range(from, to));
  }
  return Decoration.set(marks, true);
};

/** A pause that ends early, with false, once the completion is no longer wanted. */
const pause = (context: CompletionContext, ms: number): Promise<boolean> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(true), ms);
    context.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });

/**
 * A search box that knows its predicates: it completes a predicate's name at the start of a word and its values
 * after the colon, marks the names it knows, and marks as errors those it does not and the values it refuses.
 */
export const predicateSearch = ({ predicates, debounceMs = 200, onSubmit }: PredicateSearchOptions): Extension => {
  const completeNames = (prefix: string): Completion[] => {
    const lower = prefix.toLowerCase();
    return predicates
      .filter(({ name, aliases = [] }) => [name, ...aliases].some((candidate) => candidate.startsWith(lower)))
      .map(({ name, description }) => ({
        label: `${name}:`,
        detail: description,
        type: 'property',
        apply: (view, _completion, from, to) => {
          view.dispatch({ changes: { from, to, insert: `${name}:` }, selection: { anchor: from + name.length + 1 } });
          // The values follow the name, with no key pressed in between.
          startCompletion(view);
        },
      }));
  };

  const source = async (context: CompletionContext): Promise<CompletionResult | null> => {
    const point = completionAt(context.state.doc.toString(), context.pos, predicates);
    if (!point) {
      return null;
    }
    const { from, to, prefix } = point;
    if (point.kind === 'name') {
      const options = prefix === '' && !context.explicit ? [] : completeNames(prefix);
      return options.length > 0 ? { from, to, options, filter: false } : null;
    }

    const { values } = point.definition;
    if (!values) {
      return null;
    }
    let found: readonly string[];
    if (typeof values === 'function') {
      if (prefix === '' || !(await pause(context, debounceMs))) {
        return null;
      }
      found = await values(prefix);
      if (context.aborted) {
        return null;
      }
    } else {
      found = values.filter((value) => value.toLowerCase().startsWith(prefix.toLowerCase()));
    }
    return found.length > 0
      ? {
          from,
          to,
          // A lookup has matched already, by rules of its own.
          filter: false,
          options: found.map((value) => ({ label: value, type: 'enum', apply: `${quoteValue(value)} ` })),
        }
      : null;
  };

  const marks = StateField.define<DecorationSet>({
    create: (state) => decorate(state, predicates),
    update: (value, transaction) => (transaction.docChanged ? decorate(transaction.state, predicates) : value),
    provide: (field) => EditorView.decorations.from(field),
  });

  return [
    marks,
    // Nothing is chosen until an arrow or Tab chooses it, so Enter after a word searches for the word.
    autocompletion({ override: [source], activateOnTyping: true, selectOnOpen: false, icons: false }),
    Prec.highest(
      keymap.of([
        {
          key: 'Tab',
          run: (view) => {
            if (completionStatus(view.state) !== 'active') {
              return false;
            }
            if (!selectedCompletion(view.state)) {
              moveCompletionSelection(true)(view);
            }
            return acceptCompletion(view);
          },
        },
        {
          key: 'Enter',
          run: (view) => {
            if (acceptCompletion(view)) {
              return true;
            }
            onSubmit?.(view.state.doc.toString());
            // Taken even with no listener, as the box has one line.
            return true;
          },
        },
      ]),
    ),
  ];
};
