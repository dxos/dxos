//
// Copyright 2026 DXOS.org
//

import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';

import { bulletListIndentationWidth } from '../../language/markdown/styles.ts';
import { AnchorWidget } from '../../widgets/anchor.ts';
import { type ObjectLinkWatcher } from '../../widgets/object-links.ts';
import { getItemLink } from './commands.ts';
import { type Item, sealedItems, treeFacet } from './tree.ts';

/** A row shown under an item without being part of the document. */
export type LiveItem = { label: string; url: string };

/**
 * Follows the rows an item's link stands for: reports them now and on every change, or nothing for a link that stands
 * only for itself.
 */
export type LiveItemsSource = (url: string, onChange: (items: readonly LiveItem[]) => void) => () => void;

export type LiveItemsOptions = {
  source: LiveItemsSource;
  /** Follows each row's object, so its chip says what a link to it in the document would. */
  watch?: ObjectLinkWatcher;
  /** Shown in place of the rows while there are none. */
  empty?: string;
  /** Accessible name of the list of rows. */
  label?: string;
};

/** Matches the outliner's own row: its text inset and block padding. */
const ROW_INSET = 32;
const ROW_HEIGHT = 32;

const setLiveItems = StateEffect.define<{ url: string; items: readonly LiveItem[] | undefined }>();

type LiveItemsState = {
  items: ReadonlyMap<string, readonly LiveItem[]>;
  decorations: DecorationSet;
};

class LiveItemsWidget extends WidgetType {
  readonly #chips = new WeakMap<HTMLElement, { chip: AnchorWidget; element: HTMLElement }[]>();

  constructor(
    readonly items: readonly LiveItem[],
    readonly level: number,
    readonly options: LiveItemsOptions,
  ) {
    super();
  }

  override eq(other: this) {
    return this.items === other.items && this.level === other.level && this.options === other.options;
  }

  override get estimatedHeight() {
    return Math.max(this.items.length, this.options.empty ? 1 : 0) * ROW_HEIGHT;
  }

  override toDOM(view: EditorView) {
    const { watch, empty, label } = this.options;
    const root = document.createElement('div');
    root.className = 'cm-live-items';
    root.setAttribute('role', 'list');
    if (label) {
      root.setAttribute('aria-label', label);
    }
    root.style.paddingInlineStart = `${ROW_INSET + (this.level + 1) * bulletListIndentationWidth}px`;

    const chips = this.items.map((item) => {
      const chip = new AnchorWidget(
        item.label,
        item.url,
        undefined,
        undefined,
        undefined,
        watch && ((onChange) => watch(item.url, onChange)),
      );
      const row = root.appendChild(document.createElement('div'));
      row.className = 'cm-live-item';
      row.setAttribute('role', 'listitem');
      return { chip, element: row.appendChild(chip.toDOM(view)) };
    });
    if (chips.length === 0 && empty) {
      const row = root.appendChild(document.createElement('div'));
      row.className = 'cm-live-item cm-live-items-empty';
      row.setAttribute('role', 'listitem');
      row.textContent = empty;
    }

    this.#chips.set(root, chips);
    return root;
  }

  override destroy(dom: HTMLElement) {
    for (const { chip, element } of this.#chips.get(dom) ?? []) {
      chip.destroy(element);
    }
  }
}

const getLiveLinks = (state: EditorState): { item: Item; url: string }[] => {
  const links: { item: Item; url: string }[] = [];
  state.facet(treeFacet).traverse((item) => {
    const url = getItemLink(state, item);
    if (url) {
      links.push({ item, url });
    }
  });
  return links;
};

/**
 * Shows live rows as the children of an item that is one link, e.g. the results of the view it names. The rows are
 * not in the document, so nobody edits them and no two peers disagree on them; the item takes no other children.
 */
export const liveItems = (options: LiveItemsOptions): Extension => {
  const createDecorations = (state: EditorState, items: LiveItemsState['items']): DecorationSet =>
    Decoration.set(
      getLiveLinks(state).flatMap(({ item, url }) => {
        const rows = items.get(url);
        return rows
          ? [
              Decoration.widget({
                widget: new LiveItemsWidget(rows, item.level, options),
                block: true,
                side: 1,
              }).range(state.doc.lineAt(item.contentRange.to).to),
            ]
          : [];
      }),
      true,
    );

  // Block decorations change the line layout, which CodeMirror accepts from a field but not from a view plugin.
  const field = StateField.define<LiveItemsState>({
    create: () => ({ items: new Map(), decorations: Decoration.none }),
    update: (value, tr) => {
      const effects = tr.effects.filter((effect) => effect.is(setLiveItems));
      if (effects.length === 0 && tr.state.facet(treeFacet) === tr.startState.facet(treeFacet)) {
        return value;
      }

      const items = new Map(value.items);
      for (const { value } of effects) {
        if (value.items) {
          items.set(value.url, value.items);
        } else {
          items.delete(value.url);
        }
      }
      return { items, decorations: createDecorations(tr.state, items) };
    },
    provide: (field) => EditorView.decorations.from(field, ({ decorations }) => decorations),
  });

  const subscriptions = ViewPlugin.fromClass(
    class {
      readonly #subscriptions = new Map<string, () => void>();

      constructor(readonly view: EditorView) {
        this.#sync(view.state);
      }

      update({ state, startState }: ViewUpdate) {
        if (state.facet(treeFacet) !== startState.facet(treeFacet)) {
          this.#sync(state);
        }
      }

      destroy() {
        this.#subscriptions.forEach((unsubscribe) => unsubscribe());
        this.#subscriptions.clear();
      }

      #sync(state: EditorState) {
        const urls = new Set(getLiveLinks(state).map(({ url }) => url));
        for (const [url, unsubscribe] of this.#subscriptions) {
          if (!urls.has(url)) {
            unsubscribe();
            this.#subscriptions.delete(url);
            this.#set(url, undefined);
          }
        }
        for (const url of urls) {
          if (!this.#subscriptions.has(url)) {
            this.#subscriptions.set(
              url,
              options.source(url, (items) => this.#set(url, items)),
            );
          }
        }
      }

      #set(url: string, items: readonly LiveItem[] | undefined) {
        // Deferred, since a source may answer within the update that subscribed to it.
        queueMicrotask(() => {
          if (this.#subscriptions.has(url) === (items !== undefined)) {
            // Unfiltered: the outline's caret rules replace a transaction they correct, which would drop the effect.
            this.view.dispatch({ effects: setLiveItems.of({ url, items }), filter: false });
          }
        });
      }
    },
  );

  return [
    field,
    subscriptions,
    sealedItems.of((state, item) => {
      const url = getItemLink(state, item);
      return url !== undefined && !!state.field(field, false)?.items.has(url);
    }),
    liveItemsTheme,
  ];
};

// Built once: every `EditorView.theme` call mints a new stylesheet, which restyles the whole document.
const liveItemsTheme = EditorView.theme({
  '.cm-live-item': {
    display: 'flex',
    alignItems: 'center',
    minHeight: `${ROW_HEIGHT}px`,
  },
  '.cm-live-items-empty': {
    color: 'var(--color-fg-subtle)',
  },
});
