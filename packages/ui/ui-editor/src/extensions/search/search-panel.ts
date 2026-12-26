//
// Copyright 2026 DXOS.org
//

import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  selectMatches,
  setSearchQuery,
} from '@codemirror/search';
import { type Extension } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';

import {
  SearchController,
  type SearchOptions,
  type SearchPanelHandler,
  type SearchStatus,
  createSearchPanelElement,
} from './controller.ts';
import { createSearchQuery, findMatches, getSearchOptions, matchFrom, selectedMatch } from './matches.ts';

const SCROLL_OPTIONS = { y: 'nearest', yMargin: 48 } as const;

/** Drives CodeMirror's own search state, so its key bindings and match highlighting stay in step. */
class EditorSearchController extends SearchController {
  readonly #view: EditorView;

  constructor(view: EditorView) {
    super(getStatus(view));
    this.#view = view;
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
    const { state } = this.#view;
    const current = getSearchQuery(state);
    const query = createSearchQuery({ ...getSearchOptions(current), ...options });
    if (query.eq(current)) {
      return;
    }
    // A new replacement leaves the matches, and so the selection, as they are.
    const { from } = state.selection.main;
    const match = 'replace' in options ? undefined : matchFrom(findMatches(state, query), from);
    this.#view.dispatch({
      effects: [setSearchQuery.of(query), ...(match ? [EditorView.scrollIntoView(match.from, SCROLL_OPTIONS)] : [])],
      ...(match ? { selection: { anchor: match.from, head: match.to }, userEvent: 'select.search' } : {}),
    });
  }

  next(): void {
    findNext(this.#view);
  }

  previous(): void {
    findPrevious(this.#view);
  }

  replace(): void {
    replaceNext(this.#view);
  }

  replaceAll(): void {
    replaceAll(this.#view);
  }

  override selectAll(): void {
    selectMatches(this.#view);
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
export const searchPanel = (onPanel: SearchPanelHandler): Extension =>
  search({
    scrollToMatch: (range) => EditorView.scrollIntoView(range, SCROLL_OPTIONS),
    createPanel: (view) => {
      const dom = createSearchPanelElement();
      const controller = new EditorSearchController(view);
      return {
        dom,
        mount: () => onPanel({ dom, controller }),
        update: (update) => controller.update(update),
        destroy: () => onPanel(undefined),
      };
    },
  });
