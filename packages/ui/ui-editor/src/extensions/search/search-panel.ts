//
// Copyright 2026 DXOS.org
//

import {
  type SearchQuery,
  closeSearchPanel,
  getSearchQuery,
  openSearchPanel,
  search,
  setSearchQuery,
} from '@codemirror/search';
import { EditorSelection, type EditorState, type Extension, Prec } from '@codemirror/state';
import { type Command, EditorView, type ViewUpdate, keymap } from '@codemirror/view';

import {
  SearchController,
  type SearchOptions,
  type SearchPanelHandler,
  type SearchStatus,
  createSearchPanelElement,
} from './controller.ts';
import {
  type SearchMatch,
  type SearchRange,
  createSearchQuery,
  findMatches,
  getSearchOptions,
  matchBefore,
  matchFrom,
  selectedMatch,
} from './matches.ts';

const SCROLL_OPTIONS = { y: 'nearest', yMargin: 48 } as const;

/** More selections than this make the editor slow. */
const MAX_SELECTIONS = 1_000;

const getMatches = (state: EditorState): SearchMatch[] => findMatches(state, getSearchQuery(state));

/** Selects a match and brings it into view. */
const selectRange = ({ from, to }: SearchRange) => ({
  selection: { anchor: from, head: to },
  effects: EditorView.scrollIntoView(from, SCROLL_OPTIONS),
});

/** Selects a match relative to the selection; opens the search when there is nothing to look for. */
const step =
  (getMatch: (matches: SearchMatch[], selection: SearchRange) => SearchMatch | undefined): Command =>
  (view) => {
    if (!getSearchQuery(view.state).valid) {
      return openSearchPanel(view);
    }
    const match = getMatch(getMatches(view.state), view.state.selection.main);
    if (match) {
      view.dispatch({ ...selectRange(match), userEvent: 'select.search' });
    }
    // Handled with no match too, or CodeMirror's binding of the key would select an empty one.
    return true;
  };

const selectNext = step((matches, { to }) => matchFrom(matches, to));
const selectPrevious = step((matches, { from }) => matchBefore(matches, from));

/**
 * Drives CodeMirror's own search state, so its match highlighting stays in step. The commands are not CodeMirror's, which
 * also take the empty matches that `findMatches` leaves out.
 */
class EditorSearchController extends SearchController {
  readonly #view: EditorView;
  #open = false;

  constructor(view: EditorView) {
    super(getStatus(view));
    this.#view = view;
  }

  mount(): void {
    this.#open = true;
    // Later, since an editor cannot be changed while it updates.
    queueMicrotask(() => {
      if (this.#open) {
        this.#setQuery(getSearchQuery(this.#view.state));
      }
    });
  }

  destroy(): void {
    this.#open = false;
  }

  update({ state, startState, docChanged, selectionSet }: ViewUpdate): void {
    if (
      docChanged ||
      selectionSet ||
      getSearchQuery(state) !== getSearchQuery(startState) ||
      state.readOnly !== startState.readOnly
    ) {
      this.publish(getStatus(this.#view));
    }
  }

  setOptions(options: Partial<SearchOptions>): void {
    const current = getSearchQuery(this.#view.state);
    const query = createSearchQuery({ ...getSearchOptions(current), ...options });
    if (!query.eq(current)) {
      // A new replacement leaves the matches, and so the selection, as they are.
      this.#setQuery(query, { select: !('replace' in options) });
    }
  }

  /** Sets the query, and selects its first match from the selection on. */
  #setQuery(query: SearchQuery, { select = true } = {}): void {
    const { state } = this.#view;
    const match = select ? matchFrom(findMatches(state, query), state.selection.main.from) : undefined;
    this.#view.dispatch({
      effects: [setSearchQuery.of(query), ...(match ? [EditorView.scrollIntoView(match.from, SCROLL_OPTIONS)] : [])],
      ...(match ? { selection: { anchor: match.from, head: match.to }, userEvent: 'select.search' } : {}),
    });
  }

  next(): void {
    selectNext(this.#view);
  }

  previous(): void {
    selectPrevious(this.#view);
  }

  replace(): void {
    const { state } = this.#view;
    const matches = getMatches(state);
    const index = selectedMatch(matches, state.selection.main);
    const { from, to, replacement } = matches[index] ?? {};
    if (replacement === undefined) {
      this.next();
      return;
    }
    if (state.readOnly) {
      return;
    }
    const changes = state.changes({ from, to, insert: replacement });
    const next = matches.length > 1 ? matches[(index + 1) % matches.length] : undefined;
    this.#view.dispatch({
      changes,
      userEvent: 'input.replace',
      ...(next && selectRange({ from: changes.mapPos(next.from, 1), to: changes.mapPos(next.to, -1) })),
    });
  }

  replaceAll(): void {
    const { state } = this.#view;
    const changes = getMatches(state).flatMap(({ from, to, replacement }) =>
      replacement === undefined ? [] : [{ from, to, insert: replacement }],
    );
    if (!state.readOnly && changes.length > 0) {
      this.#view.dispatch({
        changes,
        userEvent: 'input.replace.all',
      });
    }
  }

  override selectAll(): void {
    const matches = getMatches(this.#view.state);
    if (matches.length > 0 && matches.length <= MAX_SELECTIONS) {
      this.#view.dispatch({
        selection: EditorSelection.create(matches.map(({ from, to }) => EditorSelection.range(from, to))),
        userEvent: 'select.search.matches',
      });
    }
    this.#view.focus();
  }

  close(): void {
    this.#view.focus();
    closeSearchPanel(this.#view);
  }
}

const getStatus = ({ state }: EditorView): SearchStatus => {
  const query = getSearchQuery(state);
  const matches = findMatches(state, query);
  return {
    options: getSearchOptions(query),
    valid: !query.search || query.valid,
    count: matches.length,
    current: selectedMatch(matches, state.selection.main) + 1,
    readOnly: state.readOnly,
  };
};

/**
 * Hands the editor's search to its host in place of CodeMirror's own panel. It opens as that does: by the toolbar's
 * button (`openSearchPanel`), and by `Mod-f` with `createBasicExtensions({ search: true })`.
 */
export const searchPanel = (onPanel: SearchPanelHandler): Extension => [
  // Before CodeMirror's own bindings of these keys.
  Prec.high(
    keymap.of(
      ['F3', 'Mod-g'].map((key) => ({
        key,
        run: selectNext,
        shift: selectPrevious,
        preventDefault: true,
      })),
    ),
  ),
  search({
    createPanel: (view) => {
      const dom = createSearchPanelElement();
      const controller = new EditorSearchController(view);
      return {
        dom,
        mount: () => {
          controller.mount();
          onPanel({ dom, controller });
        },
        update: (update) => controller.update(update),
        destroy: () => {
          controller.destroy();
          onPanel(undefined);
        },
      };
    },
  }),
];
