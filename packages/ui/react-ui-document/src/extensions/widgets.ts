//
// Copyright 2026 DXOS.org
//

import { type FC, type ReactElement, createElement } from 'react';
import { Widget, type Wordgard } from 'wordgard/editor';

/** The class of every React widget's element; the document's typography stops at it. */
export const WIDGET_CLASS = 'wg-widget';

/** Props of a React component drawn in the document; `dom` is the widget's element, which it is portaled into. */
export type WidgetComponentProps<Param> = {
  editor: Wordgard;
  dom: HTMLElement;
  value: Param;
};

export type WidgetComponent<Param> = FC<WidgetComponentProps<Param>>;

export type MountedWidget = {
  /** Stable for the life of the element, for React keys. */
  key: string;
  dom: HTMLElement;
  element: ReactElement;
};

/**
 * The React widgets an editor has drawn, which its host (`DocumentEditor.View`) renders into their elements as
 * portals, and a signal for each editor update, since a widget's value says nothing of the document around it.
 */
export class WidgetHost {
  readonly #widgets = new Map<HTMLElement, MountedWidget>();
  readonly #listeners = new Set<() => void>();
  readonly #updateListeners = new Set<() => void>();
  #snapshot: readonly MountedWidget[] = [];

  get widgets(): readonly MountedWidget[] {
    return this.#snapshot;
  }

  mount(widget: MountedWidget): void {
    this.#widgets.set(widget.dom, widget);
    this.#changed();
  }

  unmount(dom: HTMLElement): void {
    if (this.#widgets.delete(dom)) {
      this.#changed();
    }
  }

  /** Called for every editor update. */
  update(): void {
    this.#updateListeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  subscribeUpdates = (listener: () => void): (() => void) => {
    this.#updateListeners.add(listener);
    return () => this.#updateListeners.delete(listener);
  };

  #changed(): void {
    this.#snapshot = [...this.#widgets.values()];
    this.#listeners.forEach((listener) => listener());
  }
}

// Created on first use: an editor draws (and connects) its widgets while it is created, before its host sees it.
const hosts = new WeakMap<Wordgard, WidgetHost>();

export const getWidgetHost = (editor: Wordgard): WidgetHost => {
  let host = hosts.get(editor);
  if (!host) {
    host = new WidgetHost();
    hosts.set(editor, host);
  }
  return host;
};

// `connect` is given only the element, so `render` records which editor drew it.
const owners = new WeakMap<Element, Wordgard>();

// Wordgard may disconnect and reconnect an element it keeps; the same key keeps the React tree (and its focus).
const keys = new WeakMap<HTMLElement, string>();
let nextKey = 0;
const keyOf = (dom: HTMLElement): string => {
  let key = keys.get(dom);
  if (!key) {
    key = `wg-widget-${nextKey++}`;
    keys.set(dom, key);
  }
  return key;
};

export type ReactWidgetOptions<Param> = {
  /** Drawn in a `span` inside text; a `div` otherwise. */
  inline?: boolean;
  /** Widgets that are equal keep their element (and React state); defaults to `===`. */
  eq?: (a: Param, b: Param) => boolean;
  /** Whether the editor handles events from inside the widget; by default it ignores them all. */
  propagateEvent?: boolean | ((event: Event) => boolean);
  className?: string;
};

/** A widget type drawn by a React component, through the host's portals. */
export const reactWidget = <Param>(
  component: WidgetComponent<Param>,
  { inline = false, eq, propagateEvent = false, className }: ReactWidgetOptions<Param> = {},
): Widget.Type<Param> =>
  Widget.define<Param>({
    render: (_value, editor) => {
      const dom = document.createElement(inline ? 'span' : 'div');
      dom.contentEditable = 'false';
      // The content hides the native caret (Wordgard draws its own); inputs inside the widget need it back.
      dom.style.caretColor = 'auto';
      dom.classList.add(WIDGET_CLASS);
      if (className) {
        dom.classList.add(...className.split(/\s+/).filter(Boolean));
      }
      owners.set(dom, editor);
      return dom;
    },
    eq,
    propagateEvent,
    connect: (value, dom) => {
      const editor = dom instanceof HTMLElement ? owners.get(dom) : undefined;
      if (editor && dom instanceof HTMLElement) {
        const element = createElement(component, { editor, dom, value });
        getWidgetHost(editor).mount({ key: keyOf(dom), dom, element });
      }
    },
    disconnect: (_value, dom) => {
      const editor = dom instanceof HTMLElement ? owners.get(dom) : undefined;
      if (editor && dom instanceof HTMLElement) {
        getWidgetHost(editor).unmount(dom);
      }
    },
  });
