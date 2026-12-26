//
// Copyright 2026 DXOS.org
//

/** What to find in a document and what to put in its place. */
export type SearchOptions = {
  search: string;
  replace: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  /** `search` is a regular expression, whose groups `replace` names as `$1`, and its whole match as `$&`. */
  regexp: boolean;
};

export type SearchStatus = {
  options: SearchOptions;
  /** False while `search` is not a well-formed regular expression. */
  valid: boolean;
  count: number;
  /** The selected match, counted from 1; 0 when none is selected. */
  current: number;
  /** The document takes no replacements. */
  readOnly: boolean;
};

/**
 * Search in the document of an open editor, whatever its kind: a search bar draws `status` and calls the rest. The
 * selected match is the editor's own selection.
 */
export abstract class SearchController {
  readonly #listeners = new Set<() => void>();
  #status: SearchStatus;

  constructor(status: SearchStatus) {
    this.#status = status;
  }

  get status(): SearchStatus {
    return this.#status;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Changes what is searched for, and selects the first match from the selection on. */
  abstract setOptions(options: Partial<SearchOptions>): void;
  abstract next(): void;
  abstract previous(): void;
  /** Replaces the selected match and selects the next; without one, only selects the next. */
  abstract replace(): void;
  abstract replaceAll(): void;
  /** Closes the search and gives the focus back to the text. */
  abstract close(): void;
  /** Selects every match at once, in an editor with multiple selections. */
  selectAll?(): void;

  protected publish(status: SearchStatus): void {
    this.#status = status;
    this.#listeners.forEach((listener) => listener());
  }
}

/** An open search: the element its editor made room for, which the host renders a search bar into. */
export type SearchPanel = {
  dom: HTMLElement;
  controller: SearchController;
};

/** Called with the search as it opens, and with `undefined` as it closes. */
export type SearchPanelHandler = (panel: SearchPanel | undefined) => void;

/** Marks the panel's search field, which CodeMirror also looks for by this name. */
export const SEARCH_FIELD_ATTRIBUTE = 'main-field';

/** Makes the element a search bar is rendered into. */
export const createSearchPanelElement = (): HTMLElement => {
  const dom = document.createElement('div');
  dom.className = 'dx-search-panel';
  return dom;
};
