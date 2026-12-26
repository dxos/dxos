//
// Copyright 2026 DXOS.org
//

import { Leaf, Node, Plot } from 'wordgard/doc';
import { Decoration, KeyBinding, Panel, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';
import { LineBreak } from 'wordgard/types';

import {
  EditorState,
  SEARCH_FIELD_ATTRIBUTE,
  SearchController,
  type SearchMatch,
  type SearchOptions,
  type SearchPanel,
  type SearchPanelHandler,
  type SearchRange,
  type SearchStatus,
  createSearchPanelElement,
  createSearchQuery,
  defaultSearchOptions,
  findMatches,
  matchBefore,
  matchFrom,
  selectedMatch,
  selectedSearch,
} from '@dxos/ui-editor';

const SCROLL_OPTIONS = { y: 'nearest', yMargin: 48 } as const;

/** The editor draws the whole document, so a search for one letter would otherwise wrap every word of a long one. */
const MAX_HIGHLIGHTS = 1_000;

/** Stands for a chip or an image: it is no part of any word, nor of any match. */
const OBJECT_REPLACEMENT = '\uFFFC';

type SearchText = {
  /** The text as CodeMirror holds one, for its query to search. */
  state: EditorState;
  /** The runs of text in each textblock, between its chips and images: a match lies within one. */
  runs: SearchRange[];
};

const searchTexts = new WeakMap<Plot.Doc, SearchText>();

/** The document's text, padded to the document's length so that an offset in the text is a position in the document. */
const getSearchText = (doc: Plot.Doc): SearchText => {
  let searchText = searchTexts.get(doc);
  if (!searchText) {
    let text = '';
    const runs: SearchRange[] = [];
    const pad = (length: number) => {
      text += '\n'.repeat(length - text.length);
    };
    doc.iterate((node, pos) => {
      if (!(node instanceof Plot) || !node.isTextblock) {
        return;
      }
      pad(pos + 1);
      let from = text.length;
      const endRun = () => {
        if (from < text.length) {
          runs.push({ from, to: text.length });
        }
      };
      for (const child of node.content) {
        if (child.is(Leaf.Text)) {
          text += child.param;
        } else if (child.is(LineBreak.type)) {
          text += '\n';
        } else {
          endRun();
          text += OBJECT_REPLACEMENT.repeat(child.length);
          from = text.length;
        }
      }
      endRun();
      return false;
    });
    pad(doc.length);
    // Splitting at `\r\n` as well would drop a character, and shift every position after it.
    searchText = { state: EditorState.create({ doc: text, extensions: EditorState.lineSeparator.of('\n') }), runs };
    searchTexts.set(doc, searchText);
  }
  return searchText;
};

/** The matches in a document, as editor positions; none spans two blocks, or holds a chip or an image. */
export const findDocumentMatches = (doc: Plot.Doc, options: SearchOptions): SearchMatch[] => {
  if (!options.search) {
    return [];
  }
  const { state, runs } = getSearchText(doc);
  return findMatches(state, createSearchQuery(options), runs);
};

type SearchState = { open: boolean; options: SearchOptions; matches: readonly SearchMatch[] };

const setSearch = Transaction.Effect.define<Partial<Pick<SearchState, 'open' | 'options'>>>();

const searchField = GardState.Field.define<SearchState>({
  name: 'search',
  create: () => ({ open: false, options: defaultSearchOptions, matches: [] }),
  update: (state, tr) => {
    const next = tr.effects.reduce(
      (state, effect) => (effect.is(setSearch) ? { ...state, ...effect.value } : state),
      state,
    );
    if (next === state && !(state.open && tr.docChanged)) {
      return state;
    }
    return { ...next, matches: next.open ? findDocumentMatches(tr.newDoc, next.options) : [] };
  },
  provide: (field) => Panel.show.from(field, ({ open }) => (open ? createPanel : null)),
});

const matchDecoration = (attributes: Record<string, string>) => Decoration.Range.wrapper('span', { attributes });

const highlight = matchDecoration({ class: 'dx-search-match' });
const currentHighlight = matchDecoration({ 'class': 'dx-search-match', 'data-current': '1' });

const highlights = GardState.Field.Derived.define(
  (state) => {
    const { matches } = state.field(searchField);
    if (matches.length === 0) {
      return Decoration.Range.none;
    }
    const current = selectedMatch(matches, state.selection);
    // Those around the match in view, where there are too many to draw.
    const start = Math.max(0, Math.min(current - MAX_HIGHLIGHTS / 2, matches.length - MAX_HIGHLIGHTS));
    return Decoration.Range.set(
      matches
        .slice(start, start + MAX_HIGHLIGHTS)
        .map(({ from, to }, index): [Decoration.Range, number, number] => [
          start + index === current ? currentHighlight : highlight,
          from,
          to,
        ]),
    );
  },
  { name: 'search.highlights' },
);

const getStatus = ({ state }: Wordgard): SearchStatus => {
  const { options, matches } = state.field(searchField);
  return {
    options,
    valid: !options.search || createSearchQuery(options).valid,
    count: matches.length,
    current: selectedMatch(matches, state.selection) + 1,
    readOnly: state.readOnly,
  };
};

class DocumentSearchController extends SearchController {
  readonly #editor: Wordgard;

  constructor(editor: Wordgard) {
    super(getStatus(editor));
    this.#editor = editor;
  }

  update({ state, startState, selectionSet }: Wordgard.Update): void {
    if (
      selectionSet ||
      state.field(searchField) !== startState.field(searchField) ||
      state.readOnly !== startState.readOnly
    ) {
      this.publish(getStatus(this.#editor));
    }
  }

  setOptions(changes: Partial<SearchOptions>): void {
    const { state } = this.#editor;
    const options = { ...state.field(searchField).options, ...changes };
    // A new replacement leaves the matches, and so the selection, as they are.
    const match =
      'replace' in changes ? undefined : matchFrom(findDocumentMatches(state.doc, options), state.selection.from);
    this.#select(match, [setSearch.of({ options })]);
  }

  next(): void {
    this.#select(matchFrom(this.#matches(), this.#editor.state.selection.to));
  }

  previous(): void {
    this.#select(matchBefore(this.#matches(), this.#editor.state.selection.from));
  }

  replace(): void {
    const { state } = this.#editor;
    const matches = this.#matches();
    const match = matches[selectedMatch(matches, state.selection)];
    if (match?.replacement !== undefined && !state.readOnly) {
      const change = this.#replacement(match, match.replacement);
      const length = change.insert.reduce((length, node) => length + node.length, 0);
      this.#dispatch({
        changes: change,
        selection: { anchor: match.from + length },
        userEvent: 'input.replace',
      });
    }
    this.next();
  }

  replaceAll(): void {
    const changes = this.#matches().flatMap((match) =>
      match.replacement === undefined ? [] : [this.#replacement(match, match.replacement)],
    );
    if (changes.length > 0 && !this.#editor.state.readOnly) {
      this.#dispatch({
        changes,
        userEvent: 'input.replace.all',
      });
    }
  }

  close(): void {
    this.#editor.focus();
    this.#dispatch({ effects: setSearch.of({ open: false }) });
  }

  /** The editor redraws its panels later, too late for a field that shows what was typed in it from the status. */
  #dispatch(spec: Transaction.Spec): void {
    this.#editor.dispatch(spec);
    this.publish(getStatus(this.#editor));
  }

  /** Kept in the state only while the search is open, though its keys go on finding the last query after that. */
  #matches(): readonly SearchMatch[] {
    const { state } = this.#editor;
    const { open, options, matches } = state.field(searchField);
    return open ? matches : findDocumentMatches(state.doc, options);
  }

  #select(match: SearchRange | undefined, effects: Transaction.Effect<unknown>[] = []): void {
    this.#dispatch({
      effects: match ? [...effects, Wordgard.scrollIntoView(match.from, SCROLL_OPTIONS)] : effects,
      ...(match ? { selection: { anchor: match.from, head: match.to }, userEvent: 'select.search' } : {}),
    });
  }

  /**
   * The replacement takes the marks of the text it replaces, and in code its lines; an empty text node is invalid, so a
   * deletion has none.
   */
  #replacement({ from, to }: SearchRange, replacement: string) {
    const start = this.#editor.state.doc.resolve(from);
    const code = start.textblockParent?.node.type.hasRole(Node.Role.Code);
    const marks = start.nodeAfter?.marks;
    const lines = code ? replacement.split(/\r\n?|\n/) : [replacement.replace(/[\r\n]+/g, ' ')];
    const insert = lines.flatMap((line, index) => [
      ...(index > 0 ? [LineBreak.withMarks(marks ?? [])] : []),
      ...(line ? [Leaf.text(line, marks)] : []),
    ]);
    return { from, to, insert };
  }
}

const panelHandler = GardState.Facet.define<SearchPanelHandler>();

const createPanel: Panel.Constructor = (editor) => {
  const dom = createSearchPanelElement();
  const controller = new DocumentSearchController(editor);
  const notify = (panel: SearchPanel | undefined) =>
    editor.state.facet(panelHandler.reader).forEach((onPanel) => onPanel(panel));
  return {
    dom,
    connect: () => notify({ dom, controller }),
    update: (update) => controller.update(update),
    disconnect: () => notify(undefined),
  };
};

/** Whether the editor has `search()`, as a toolbar offering it asks. */
export const canSearch = (state: GardState): boolean => state.field(searchField, false) !== undefined;

/** Opens the search, for the selected text if there is some, or goes back to its field; false without `search()`. */
export const openSearch = (editor: Wordgard): boolean => {
  const { state } = editor;
  const search = state.field(searchField, false);
  if (!search) {
    return false;
  }
  const { from, to } = state.selection;
  const selected = selectedSearch(state.doc.textContent({ from, to }));
  const options = selected ? { ...search.options, search: selected } : search.options;
  const match = matchFrom(findDocumentMatches(state.doc, options), from);
  editor.dispatch({
    effects: [
      setSearch.of({ open: true, options }),
      ...(match ? [Wordgard.scrollIntoView(match.from, SCROLL_OPTIONS)] : []),
    ],
    ...(match ? { selection: { anchor: match.from, head: match.to }, userEvent: 'select.search' } : {}),
  });
  if (search.open) {
    const field = Panel.get(editor, createPanel)?.dom.querySelector<HTMLInputElement>(`[${SEARCH_FIELD_ATTRIBUTE}]`);
    field?.focus();
    field?.select();
  }
  return true;
};

/** Runs a step of the last search; before there has been one, opens it. */
const step = (run: (controller: SearchController) => void) => (editor: Wordgard) => {
  if (!editor.state.field(searchField).options.search) {
    return openSearch(editor);
  }
  run(new DocumentSearchController(editor));
  return true;
};

export type SearchExtensionOptions = {
  /** Called with the open search, for the host to render a search bar into (`SearchBar`). */
  onPanel: SearchPanelHandler;
};

/**
 * Search and replace in a Wordgard editor, which has none of its own: the counterpart of `searchPanel` for CodeMirror,
 * with the same queries, keys (`Mod-f`, `Mod-g`, `F3`) and search bar.
 */
export const search = ({ onPanel }: SearchExtensionOptions): GardState.Extension => [
  searchField,
  highlights,
  panelHandler.of(onPanel),
  Decoration.Range.source.of((state) => state.field(highlights)),
  KeyBinding.of({ key: 'Mod-f', run: openSearch }),
  ['F3', 'Mod-g'].map((key) =>
    KeyBinding.of({
      key,
      run: step((controller) => controller.next()),
      shift: step((controller) => controller.previous()),
    }),
  ),
  Wordgard.theme({
    '.dx-search-match': {
      margin: '0 -3px',
      padding: '3px',
      borderRadius: '3px',
      background: 'var(--color-cm-highlight-surface)',
      color: 'var(--color-cm-highlight)',
    },
    '.dx-search-match[data-current="1"]': {
      outline: '2px solid var(--color-focus)',
    },
  }),
];
