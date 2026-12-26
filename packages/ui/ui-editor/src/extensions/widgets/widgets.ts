//
// Copyright 2025 DXOS.org
//

// Widgets: syntax-tree ranges replaced by CodeMirror widgets — native ones rendered inline, React/Solid
// ones portaled by the host into a placeholder. This module owns everything after a match: the one
// decoration field (block decorations cannot come from a view plugin), the placeholder lifecycle the
// host renders portals from, widget state and context effects, and bookmark navigation. What is
// matched is a matcher's business: `xmlTags` claims XML elements, `objectLinks` object links.

import { redo, undo } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import {
  type EditorState,
  type Extension,
  Facet,
  Prec,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  type WidgetType,
  keymap,
} from '@codemirror/view';
import { type SyntaxNodeRef } from '@lezer/common';
import { type FunctionComponent, type ReactNode } from 'react';

import { log } from '@dxos/log';

import { type Range } from '../../types/index.ts';
import { decorationSetToArray } from '../../util/index.ts';
import { crawlerLineEffect } from '../streaming/index.ts';
import { StubWidget, WIDGET_ROOT_ATTRIBUTE, type WidgetNotifier } from './stub.ts';

//
// Types
//

/**
 * StateEffect for navigating to previous bookmark.
 */
export const navigatePreviousEffect = StateEffect.define<void>();

/**
 * StateEffect for navigating to next bookmark.
 */
export const navigateNextEffect = StateEffect.define<void>();

/**
 * Dispatch function for updating state.
 */
export type StateDispatch<T> = T | ((state: T) => T);

/**
 * Manages widget state.
 */
export interface WidgetStateManager {
  updateWidget<T>(id: string, props: StateDispatch<T>): void;
}

export type WidgetEventHandler<TEvent = unknown> = (event: TEvent) => void;

/**
 * Props every widget receives: what matched (`_tag`), where, and the host's context. `TProps`
 * defaults to an index signature (rather than `unknown`) so a matcher can carry the tag's own
 * caller-defined attributes (see `xml-tags.ts`) without narrowing them first.
 */
export type WidgetProps<TProps = Record<string, unknown>, TContext = unknown> = TProps & {
  _tag: string;
  view?: EditorView | null;
  range: Range;
  children?: ReactNode[];
  context?: TContext;
  onEvent?: WidgetEventHandler;
};

/**
 * Factory for creating widgets.
 */
export type WidgetFactory<TProps extends WidgetProps = WidgetProps> = (props: TProps) => WidgetType | null;

/**
 * How a match is rendered.
 * NOTE: Widgets should NOT use top/bottom margins (it causes unstable measurements while scrolling which leads to jumps).
 * If required, use encapsulated divs with padding instead.
 */
export type WidgetDef<TProps extends WidgetProps = WidgetProps> = {
  /**
   * Block widget.
   */
  block?: boolean;

  /**
   * Debug only.
   */
  debug?: boolean;

  /**
   * React/Solid widget (rendered in portals outside of the editor).
   */
  Component?: FunctionComponent<TProps>;

  /**
   * Native widget (rendered inline).
   */
  factory?: WidgetFactory<TProps>;

  /**
   * Reserved block height (px) derived from the widget's props (e.g. parsed from the image label),
   * used to size the placeholder and CodeMirror's viewport estimate before the React content mounts.
   * Only meaningful for block widgets.
   */
  estimatedHeight?: (props: TProps) => number | undefined;

  /**
   * How `estimatedHeight` is applied: `fixed` (default) pins the block, `min` treats it as a floor.
   * Use `min` for a widget whose height changes after it mounts — a disclosure, a growing log —
   * since a pinned box cannot open and clips what it holds.
   */
  heightMode?: 'fixed' | 'min';

  /**
   * Keep a block's placeholder (and portal) mounted across viewport culls and decoration rebuilds
   * even without a reserved height — otherwise only known-height blocks are kept. For a bounded set
   * of widgets (a document's embeds), not a stream: every kept block stays mounted off screen.
   */
  keepAlive?: boolean;
};

export type WidgetState = {
  id: string;
  root: HTMLElement;
  props: WidgetProps;
  Component: FunctionComponent<WidgetProps>;
};

export type { WidgetNotifier };

//
// Effects
//

/**
 * Update context.
 */
export const widgetContextEffect = StateEffect.define<unknown>();

/**
 * Reset all state.
 */
export const widgetResetEffect = StateEffect.define();

/**
 * Force a full decoration rebuild without a document change — dispatched once background parsing of a
 * long document completes, so blocks past the initial parse window are decorated without needing an edit.
 */
export const widgetRebuildEffect = StateEffect.define();

/** A widget update either replaces the accumulated props outright or derives them from the prior value. */
type WidgetPropsUpdate = Partial<WidgetProps> | ((prev: Partial<WidgetProps> | undefined) => Partial<WidgetProps>);

/**
 * Update widget.
 */
export const widgetUpdateEffect = StateEffect.define<{ id: string; value: WidgetPropsUpdate }>();

//
// Matchers
//

/** Widget props updates accumulated by id, merged over a widget's baked props at mount/re-render. */
type WidgetStateMap = Record<string, Partial<WidgetProps>>;

/** What a matcher sees for one node of the tree walk. */
export type WidgetMatchContext = {
  state: EditorState;
  /** Opaque host-supplied value (theme, callbacks, …); narrowed by the host's own widget code. */
  context: unknown;
  widgetStateMap: WidgetStateMap;
  notifier: WidgetNotifier;
  /**
   * Counters by key, for ids that must not depend on document position. A matcher that uses one names its key in the
   * decoration's `counter` spec, so that a rebuild of the document's end goes on from the widgets before it.
   */
  counters: Map<string, number>;
};

/** What a matcher sees for the document tail after the walk. */
export type WidgetTailContext = Omit<WidgetMatchContext, 'counters'> & {
  range: Range;
};

export type WidgetMatch = {
  from: number;
  to: number;
  decoration: Decoration;
  /** Start of an unclosed streaming range, which the next rebuild starts from. */
  streamingFrom?: number;
};

/**
 * Turns syntax nodes into widget decorations. Matchers are contributed by extensions such as
 * `xmlTags` and `objectLinks` and run in the order they are registered.
 */
export type WidgetMatcher = {
  /** Syntax node types this matcher claims; a claimed node is not descended into. */
  nodes: string[];
  /** Whether any of the matcher's widgets is in debug mode. */
  debug?: boolean;
  match: (node: SyntaxNodeRef, ctx: WidgetMatchContext) => WidgetMatch | undefined;
  /** Runs after the walk over the rebuilt range — for markup the parser has not closed yet. */
  tail?: (ctx: WidgetTailContext) => WidgetMatch | undefined;
};

/** Matchers, in registration order. */
export const widgetMatchersFacet = Facet.define<WidgetMatcher, readonly WidgetMatcher[]>({
  combine: (matchers) => matchers,
});

//
// Host
//

export type WidgetHostOptions = {
  /** Tags to bookmark for navigation. */
  bookmarks?: string[];

  /** Called when widgets are mounted or unmounted. */
  setWidgets?: (widgets: WidgetState[]) => void;
};

const widgetHostFacet = Facet.define<WidgetHostOptions, WidgetHostOptions>({
  combine: (options) => ({
    setWidgets: options.find((option) => option.setWidgets)?.setWidgets,
    bookmarks: options.flatMap((option) => option.bookmarks ?? []),
  }),
});

/**
 * The host's side of the widget lifecycle: where portaled widgets are reported, and which tags
 * bookmark navigation jumps between. One per editor, alongside the matchers it hosts.
 */
export const widgetHost = (options: WidgetHostOptions): Extension => widgetHostFacet.of(options);

//
// Widget creation
//

/** Stable id for portaled React/Solid widgets; explicit `id` on the tag wins for `updateWidget`. */
export const widgetId = (explicit: unknown, fallback: string): string =>
  typeof explicit === 'string' && explicit.length > 0 ? explicit : fallback;

export type CreateWidgetOptions<TProps extends WidgetProps> = {
  def: WidgetDef<TProps>;
  id: string;
  props: TProps;
  notifier: WidgetNotifier;
  /** The matched text, so a rebuilt widget with the same id is still replaced when its source changed. */
  signature?: string;
  streaming?: boolean;
};

/**
 * The widget a definition renders for a match: the factory's native widget, or a placeholder the host
 * portals the component into. Undefined when the definition has neither, or the factory declines.
 */
export const createWidget = <TProps extends WidgetProps>({
  def,
  id,
  props,
  notifier,
  signature,
  streaming,
}: CreateWidgetOptions<TProps>): WidgetType | undefined => {
  if (def.factory) {
    return def.factory(props) ?? undefined;
  }
  if (def.Component) {
    // Known-height block widgets get their reserved height so the placeholder's fixed-height
    // keep-alive applies before the component mounts.
    const blockHeight = def.block ? def.estimatedHeight?.(props) : undefined;
    const widget = new StubWidget({
      id,
      Component: def.Component,
      props,
      notifier,
      signature,
      streaming,
      block: !!def.block,
      blockHeight,
      heightMode: def.heightMode,
      keepAlive: def.keepAlive,
      debug: def.debug,
    });
    return widget;
  }
  return undefined;
};

//
// State
//

/**
 * Context state.
 */
const widgetContextStateField = StateField.define<unknown>({
  create: () => undefined,
  update: (value, tr) => {
    for (const effect of tr.effects) {
      if (effect.is(widgetContextEffect)) {
        return effect.value;
      }
    }

    return value;
  },
});

/**
 * Widget state management.
 */
const widgetStateMapStateField = StateField.define<WidgetStateMap>({
  create: () => ({}),
  update: (map, tr) => {
    // Reduce over every effect: a transaction may carry several updates (or a reset followed by them),
    // and returning on the first would silently drop the rest.
    let next = map;
    for (const effect of tr.effects) {
      if (effect.is(widgetResetEffect)) {
        next = {};
      } else if (effect.is(widgetUpdateEffect)) {
        // Update accumulated widget props by id.
        const { id, value } = effect.value;
        log('widget updated', { id, value });
        next = { ...next, [id]: typeof value === 'function' ? value(next[id]) : value };
      }
    }

    return next;
  },
});

/** The accumulated state a host has reported for a widget id, if any. */
export const getWidgetState = (state: EditorState, id: string): Partial<WidgetProps> | undefined =>
  state.field(widgetStateMapStateField, false)?.[id];

/**
 * Re-applies the accumulated widget state at mount time.
 *
 * A widget's props are baked when its decoration is built, but state can be dispatched before the
 * widget mounts — rehydration after a document reset targets widgets that are still outside
 * CodeMirror's viewport, and `widgetUpdateEffect` alone rebuilds no decorations. Such a widget would
 * otherwise mount with the stale props it was built with, since `StubWidget.eq` (id equality) stops a
 * later rebuild from replacing the instance.
 */
const withCurrentWidgetState = (state: WidgetState): WidgetState => {
  const view: EditorView | null | undefined = state.props?.view;
  const widgetState = view?.state.field(widgetStateMapStateField, false)?.[state.id];
  return widgetState ? { ...state, props: { ...state.props, ...widgetState } } : state;
};

/**
 * Manages the collection of widgets.
 */
const createWidgetMap = (setWidgets?: WidgetHostOptions['setWidgets'], debug = false): WidgetNotifier => {
  const widgets = new Map<string, WidgetState>();

  // TODO(burdon): Batch updates?
  const notifier = {
    mounted: (rawState: WidgetState) => {
      const state = withCurrentWidgetState(rawState);
      const isNew = !widgets.has(state.id);
      widgets.set(state.id, state);
      // Only a genuinely new id changes the portal set (blank-frame culprit); re-parents just re-notify.
      if (debug && isNew) {
        log.info('widget-map: mounted', { id: state.id, count: widgets.size });
      }
      setWidgets?.([...widgets.values()]);
    },
    updated: (id: string, widgetState: Partial<WidgetProps>) => {
      const current = widgets.get(id);
      if (!current || !widgetState) {
        return;
      }

      widgets.set(id, { ...current, props: { ...current.props, ...widgetState } });
      setWidgets?.([...widgets.values()]);
    },
    unmounted: (id: string, root?: HTMLElement | null) => {
      // Stale destroy: a replacement widget (same id) already registered a newer root — CodeMirror
      // draws the replacement before destroying the old instance, and deleting here would orphan
      // the live placeholder with no portal (embeds vanished until a view-mode toggle).
      const current = widgets.get(id);
      if (!current || (root && current.root !== root)) {
        return;
      }
      widgets.delete(id);
      // A cull drops the portal for a frame before it re-mounts — this is the blank-space window.
      if (debug) {
        log.info('widget-map: unmounted', { id, count: widgets.size });
      }
      setWidgets?.([...widgets.values()]);
    },
    reconcile: (liveIds: Set<string>) => {
      let changed = false;
      for (const id of [...widgets.keys()]) {
        if (!liveIds.has(id)) {
          widgets.delete(id);
          changed = true;
        }
      }
      if (changed) {
        if (debug) {
          log.info('widget-map: reconcile pruned', { live: [...liveIds], count: widgets.size });
        }
        setWidgets?.([...widgets.values()]);
      }
    },
  } satisfies WidgetNotifier;

  return notifier;
};

type WidgetDecorationSet = {
  from: number;
  /** Start position of an active unclosed streaming tag (for rebuild range). */
  streamingFrom?: number;
  decorations: DecorationSet;
  /** `decorations` as the ranges the caret skips; block widgets are widened past their line breaks. */
  atomic: DecorationSet;
  /** Created with the field, from the host's `setWidgets`; the update plugin reports through it. */
  notifier: WidgetNotifier;
};

/** Counts the widgets that end by a position, by the counter each one used. */
const countWidgets = (decorations: DecorationSet, to: number): Map<string, number> => {
  const counters = new Map<string, number>();
  for (const range of decorationSetToArray(decorations)) {
    const { counter } = range.value.spec;
    if (typeof counter === 'string' && range.to <= to) {
      counters.set(counter, (counters.get(counter) ?? 0) + 1);
    }
  }
  return counters;
};

/** Ceiling on parsing ahead of the background parser; past it `parseProgressPlugin` rebuilds. */
const PARSE_BUDGET = 50;

/**
 * Creates widget decorations over `range` by handing each claimed node to the matchers, then the
 * document tail for markup the parser has not closed yet.
 */
const buildDecorations = (
  state: EditorState,
  range: Range,
  notifier: WidgetNotifier,
  /** Uses of each counter before the range. */
  counters = new Map<string, number>(),
  /** Parse ahead of the background parser rather than reading a partial tree — see {@link PARSE_BUDGET}. */
  forceParse = false,
): Omit<WidgetDecorationSet, 'notifier'> => {
  const matchers = state.facet(widgetMatchersFacet);
  const context = state.field(widgetContextStateField, false);
  const widgetStateMap = state.field(widgetStateMapStateField, false) ?? {};
  const builder = new RangeSetBuilder<Decoration>();

  // A fresh view has parsed only about a viewport, so a large payload's `Element` is absent at
  // first paint and its markup renders raw until a rebuild — the flash on a remounted row.
  const tree = (forceParse ? ensureSyntaxTree(state, range.to, PARSE_BUDGET) : null) ?? syntaxTree(state);
  if (!tree || (tree.type.name === 'Program' && tree.length === 0)) {
    return { from: range.from, decorations: Decoration.none, atomic: Decoration.none };
  }

  let last = range.from;
  let streamingFrom: number | undefined;
  const ctx: WidgetMatchContext = { state, context, widgetStateMap, notifier, counters };
  // Collected, then added sorted: the builder requires ascending ranges, and the streaming tail
  // can start before a link the tree walk already matched in a later paragraph.
  const matches: WidgetMatch[] = [];

  tree.iterate({
    from: range.from,
    to: range.to,
    enter: (node) => {
      const claimants = matchers.filter((matcher) => matcher.nodes.includes(node.type.name));
      if (claimants.length === 0) {
        return;
      }

      for (const matcher of claimants) {
        try {
          const match = matcher.match(node, ctx);
          if (match) {
            matches.push(match);
            // Track last widget (NOTE: range is inclusive).
            last = match.to - 1;
            break;
          }
        } catch (err) {
          log.catch(err);
        }
      }

      // Don't descend into children.
      return false;
    },
  });

  for (const matcher of matchers) {
    const match = matcher.tail?.({ state, range, context, widgetStateMap, notifier });
    if (match) {
      // The tail claims everything after it: a match the walk made inside that range would overlap.
      const kept = matches.filter((candidate) => candidate.to <= match.from);
      matches.length = 0;
      matches.push(...kept, match);
      streamingFrom = match.streamingFrom;
      last = match.from;
      // Only one streaming range at a time.
      break;
    }
  }

  for (const match of matches.sort((a, b) => a.from - b.from || a.to - b.to)) {
    builder.add(match.from, match.to, match.decoration);
  }

  const decorations = builder.finish();
  return { from: last, streamingFrom, decorations, atomic: atomicRanges(state, decorations) };
};

/**
 * Builds and maintains the widget decorations.
 * Must be a StateField because block decorations cannot be provided via ViewPlugin.
 */
const widgetDecorationsField = StateField.define<WidgetDecorationSet>({
  create: (state) => {
    const { setWidgets } = state.facet(widgetHostFacet);
    const debug = state.facet(widgetMatchersFacet).some((matcher) => matcher.debug);
    const notifier = createWidgetMap(setWidgets, debug);
    // Forced only here, so a streamed chunk is not charged for a parse it will get anyway.
    return { ...buildDecorations(state, { from: 0, to: state.doc.length }, notifier, undefined, true), notifier };
  },
  update: ({ from, streamingFrom, decorations, atomic, notifier }, tr) => {
    const rebuild = (range: Range): WidgetDecorationSet => ({
      ...buildDecorations(tr.state, range, notifier),
      notifier,
    });
    const whole = { from: 0, to: tr.state.doc.length };

    // Check for reset effect.
    for (const effect of tr.effects) {
      if (effect.is(widgetResetEffect)) {
        if (tr.docChanged) {
          return rebuild(whole);
        }
        return { from: 0, decorations: Decoration.none, atomic: Decoration.none, notifier };
      }
      // Full rebuild once background parsing has advanced (no document change).
      if (effect.is(widgetRebuildEffect)) {
        return rebuild(whole);
      }
      // Widget props capture the context at build time and `StubWidget.eq` compares ids, so a context
      // set after the first build would otherwise never reach a widget — leaving its callbacks bound to
      // `undefined` for the life of the document.
      if (effect.is(widgetContextEffect)) {
        return rebuild(whole);
      }
    }

    if (tr.docChanged) {
      const { state } = tr;
      // Flag if the transaction has modified the head of the document.
      const reset = tr.changes.touchesRange(0, from);
      if (reset) {
        log('document reset', { from, to: state.doc.length });
        // Full rebuild from start.
        return rebuild(whole);
      } else {
        // Rebuild from the streaming tag start (if active) so the tree walk can detect completion.
        const rebuildFrom = streamingFrom ?? from;
        const result = buildDecorations(
          state,
          { from: rebuildFrom, to: state.doc.length },
          notifier,
          countWidgets(decorations, rebuildFrom),
        );
        const next = decorations.update({
          // Remove old streaming decorations — they are rebuilt each tick.
          filter: (_f, _t, deco) => !deco.spec.streaming,
          add: decorationSetToArray(result.decorations),
        });
        return {
          from: result.from,
          streamingFrom: result.streamingFrom,
          decorations: next,
          atomic: atomicRanges(state, next),
          notifier,
        };
      }
    }

    return { from, streamingFrom, decorations, atomic, notifier };
  },
  provide: (field) => [
    EditorView.decorations.from(field, (v) => v.decorations),
    EditorView.atomicRanges.of((view) => view.state.field(field).atomic || Decoration.none),
  ],
});

/**
 * The ranges cursor motion skips over. A block widget replaces whole lines, so both ends of its own
 * range sit on the hidden line and the caret vanished there for two presses; widened by the line
 * breaks on either side, a single press lands on the neighbouring line instead.
 */
const atomicRanges = (state: EditorState, decorations: DecorationSet): DecorationSet =>
  Decoration.set(
    decorationSetToArray(decorations).map((range) =>
      range.value.spec.block
        ? range.value.range(Math.max(0, range.from - 1), Math.min(state.doc.length, range.to + 1))
        : range.value.range(range.from, range.to),
    ),
    true,
  );

//
// Plugins
//

/**
 * Debug-only: flag large single-event scroll deltas (the "jump") so they can be correlated with the
 * widget lifecycle trace. A smooth user scroll produces small per-event deltas; a jump-to-top is one
 * big negative delta to near-zero.
 */
const scrollJumpMonitor = (() => {
  let last = -1;
  return EditorView.domEventHandlers({
    scroll: (_event, view) => {
      if (!view.state.facet(widgetMatchersFacet).some((matcher) => matcher.debug)) {
        return;
      }
      const top = view.scrollDOM.scrollTop;
      if (last >= 0 && Math.abs(top - last) > 600) {
        log.warn('widgets: scroll jump', {
          from: Math.round(last),
          to: Math.round(top),
          delta: Math.round(top - last),
        });
      }
      last = top;
    },
  });
})();

/**
 * Re-decorate whenever the syntax tree changes. `StateField.create` (and incremental rebuilds) see
 * only the tree parsed so far: background parsing extends it later, and a parse that runs out of time
 * skips ranges outside the viewport and parses them as they scroll in, neither with a document change.
 * Edits rebuild too: the incremental merge duplicates a widget appended after the last one (see the
 * `xml-tags` invariant tests), and this rebuild settles it. Rebuilds within one task coalesce.
 */
const parseProgressPlugin = ViewPlugin.fromClass(
  class {
    #pending = false;

    update(update: ViewUpdate) {
      if (this.#pending || syntaxTree(update.startState) === syntaxTree(update.state)) {
        return;
      }
      this.#pending = true;
      // Defer: cannot dispatch during an update.
      queueMicrotask(() => {
        this.#pending = false;
        update.view.dispatch({ effects: widgetRebuildEffect.of(null) });
      });
    }
  },
);

/**
 * Navigation keys; active only when the host bookmarks something.
 */
const keyHandlers = Prec.highest(
  keymap.of([
    {
      key: 'Mod-ArrowUp',
      run: (view) => {
        if (!view.state.facet(widgetHostFacet).bookmarks?.length) {
          return false;
        }
        view.dispatch({ effects: navigatePreviousEffect.of() });
        return true;
      },
    },
    {
      key: 'Mod-ArrowDown',
      run: (view) => {
        if (!view.state.facet(widgetHostFacet).bookmarks?.length) {
          return false;
        }
        view.dispatch({ effects: navigateNextEffect.of() });
        return true;
      },
    },
  ]),
);

/** The element a widget marks as its focus stop with `tabindex="0"`. */
const focusTarget = (root: Element): HTMLElement | undefined =>
  root.querySelector<HTMLElement>('[tabindex="0"]') ?? undefined;

/** The focus target of the first block widget drawn within `[from, to]`. */
const focusableBlock = (view: EditorView, from: number, to: number): HTMLElement | undefined => {
  for (const root of view.contentDOM.querySelectorAll<HTMLElement>(`[${WIDGET_ROOT_ATTRIBUTE}]`)) {
    const pos = view.posAtDOM(root);
    if (pos >= from && pos <= to) {
      return focusTarget(root);
    }
  }
};

/** The element to focus for a block widget, or undefined when it takes none. */
type FocusBlock = (block: Range) => HTMLElement | undefined;

const focusBlockIn =
  (view: EditorView): FocusBlock =>
  (block) =>
    focusableBlock(view, block.from, block.to);

/** The block widget whose range covers the whole of `line`, so the line has no text of its own. */
const blockOnLine = (state: EditorState, line: Range): Range | undefined =>
  decorationSetToArray(state.field(widgetDecorationsField).decorations).find(
    (range) => range.value.spec.block && range.from <= line.from && range.to >= line.to,
  );

/**
 * The first stop at or past `pos` in one direction: `pos` unless its line is a block's, else the near edge of the next
 * text line, or a block on the way that `focus` takes. Undefined when only blocks are left.
 */
const nextStop = (
  state: EditorState,
  pos: number,
  forward: boolean,
  focus?: FocusBlock,
): number | HTMLElement | undefined => {
  const { doc } = state;
  let line = doc.lineAt(pos);
  for (let block = blockOnLine(state, line); block; block = blockOnLine(state, line)) {
    const element = focus?.(block);
    if (element) {
      return element;
    }
    const edge = doc.lineAt(forward ? block.to : block.from);
    if (forward ? edge.to >= doc.length : edge.from === 0) {
      return undefined;
    }
    line = doc.lineAt(forward ? edge.to + 1 : edge.from - 1);
  }
  return line.number === doc.lineAt(pos).number ? pos : forward ? line.from : line.to;
};

/** The first stop past `range` in one direction: text beside it on its own line, else `nextStop` from the next line. */
const stopPast = (
  state: EditorState,
  range: Range,
  forward: boolean,
  focus?: FocusBlock,
): number | HTMLElement | undefined => {
  const { doc } = state;
  const line = doc.lineAt(forward ? range.to : range.from);
  if (forward ? range.to < line.to : range.from > line.from) {
    return forward ? range.to : range.from;
  }
  if (forward ? line.to >= doc.length : line.from === 0) {
    return undefined;
  }
  return nextStop(state, forward ? line.to + 1 : line.from - 1, forward, focus);
};

/**
 * Arrowing off a text line onto a block widget that takes focus focuses it: up or down from the line's edge visual
 * line, right from its end, left from its start. Blocks that take no focus are passed. `handleBlockWidgetKey` leads
 * back out.
 */
const enterBlock =
  (forward: boolean, vertical: boolean) =>
  (view: EditorView): boolean => {
    const { main } = view.state.selection;
    if (!main.empty) {
      return false;
    }
    const line = view.state.doc.lineAt(main.head);
    if (vertical) {
      // Within a wrapped line the caret moves as usual.
      if (view.state.doc.lineAt(view.moveVertically(main, forward).head).number === line.number) {
        return false;
      }
    } else if (main.head !== (forward ? line.to : line.from)) {
      return false;
    }
    const stop = stopPast(view.state, line, forward, focusBlockIn(view));
    if (stop === undefined || typeof stop === 'number') {
      return false;
    }
    stop.focus();
    return true;
  };

const blockFocusKeys = Prec.high(
  keymap.of([
    { key: 'ArrowDown', run: enterBlock(true, true) },
    { key: 'ArrowUp', run: enterBlock(false, true) },
    { key: 'ArrowRight', run: enterBlock(true, false) },
    { key: 'ArrowLeft', run: enterBlock(false, false) },
  ]),
);

/** Focuses block widget `id` once its content mounts, or the editor when it does not. */
const refocusBlock = (view: EditorView, id: string, frames = 5) => {
  const root = view.contentDOM.querySelector(`[${WIDGET_ROOT_ATTRIBUTE}="${CSS.escape(id)}"]`);
  const element = root ? focusTarget(root) : undefined;
  element?.focus();
  if (element && document.activeElement === element) {
    return;
  }
  if (frames > 0) {
    requestAnimationFrame(() => refocusBlock(view, id, frames - 1));
  } else {
    view.focus();
  }
};

/** The range of the block widget drawn by a widget root. */
const blockRangeOf = (view: EditorView, root: Element): Range | undefined => {
  const pos = view.posAtDOM(root);
  const { decorations } = view.state.field(widgetDecorationsField);
  return decorationSetToArray(decorations).find(
    (range) => range.value.spec.block && pos >= range.from && pos <= range.to,
  );
};

const focusText = (view: EditorView, anchor: number) => {
  view.dispatch({ selection: { anchor }, scrollIntoView: true });
  view.focus();
};

/**
 * Leaves a block widget on one side, for the next block there that takes focus or else the text past it. Without
 * `intoBlock` it goes straight to the text. False when there is neither on that side.
 */
const leaveBlock = (view: EditorView, range: Range, forward: boolean, intoBlock = true): boolean => {
  const stop = stopPast(view.state, range, forward, intoBlock ? focusBlockIn(view) : undefined);
  if (stop === undefined) {
    return false;
  }
  if (typeof stop === 'number') {
    focusText(view, stop);
  } else {
    stop.focus();
  }
  return true;
};

/** Swaps the lines of a block widget with the line on one side, leaving the cursor in the text beside it. */
const moveBlock = (view: EditorView, range: Range, forward: boolean) => {
  const { state } = view;
  const { doc } = state;
  const start = doc.lineAt(range.from);
  const end = doc.lineAt(range.to);
  if (forward ? end.to >= doc.length : start.from === 0) {
    return;
  }
  const other = doc.lineAt(forward ? end.to + 1 : start.from - 1);
  const lines = doc.sliceString(start.from, end.to);
  const changes = forward
    ? { from: start.from, to: other.to, insert: `${other.text}\n${lines}` }
    : { from: other.from, to: end.to, insert: `${lines}\n${other.text}` };
  const shift = (forward ? 1 : -1) * (other.length + 1);
  const moved = { from: range.from + shift, to: range.to + shift };
  const next = state.update({ changes }).state;
  const anchor = stopPast(next, moved, !forward) ?? stopPast(next, moved, forward);
  view.dispatch({
    changes,
    selection: typeof anchor === 'number' ? { anchor } : undefined,
    scrollIntoView: true,
    userEvent: 'move.line',
  });
};

export type BlockWidgetKey = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;

/**
 * The keys of a block widget whose own element has focus, so it is selected as a whole: the arrows move to the next
 * block on their side that takes focus or the text there, Escape to the text after it (or before it when none follows),
 * Alt with Up or Down moves it as a line, undo and redo act on the document, and Backspace or Delete removes it; a
 * read-only document neither moves nor removes it. True when the key was handled. The editor's cursor stays in text.
 */
export const handleBlockWidgetKey = (view: EditorView, element: Element, event: BlockWidgetKey): boolean => {
  const root = element.closest(`[${WIDGET_ROOT_ATTRIBUTE}]`);
  const id = root?.getAttribute(WIDGET_ROOT_ATTRIBUTE);
  const range = root ? blockRangeOf(view, root) : undefined;
  if (!id || !range) {
    return false;
  }
  if (event.ctrlKey || event.metaKey) {
    const key = event.key.toLowerCase();
    const command = key === 'z' ? (event.shiftKey ? redo : undo) : key === 'y' && !event.shiftKey ? redo : undefined;
    if (!command || event.altKey) {
      return false;
    }
    if (command(view)) {
      refocusBlock(view, id);
    }
    return true;
  }
  if (event.shiftKey) {
    return false;
  }
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      leaveBlock(view, range, event.key === 'ArrowRight');
      return true;
    }
    case 'ArrowUp':
    case 'ArrowDown': {
      const forward = event.key === 'ArrowDown';
      if (event.altKey) {
        if (!view.state.readOnly) {
          moveBlock(view, range, forward);
          refocusBlock(view, id);
        }
      } else {
        leaveBlock(view, range, forward);
      }
      return true;
    }
    case 'Escape': {
      if (!leaveBlock(view, range, true, false) && !leaveBlock(view, range, false, false)) {
        view.focus();
      }
      return true;
    }
    case 'Backspace':
    case 'Delete': {
      const { state } = view;
      if (state.readOnly) {
        return true;
      }
      // A block on a line of its own goes with one line break; one with text beside it goes alone.
      const { doc } = state;
      const alone =
        (range.from === 0 || doc.sliceString(range.from - 1, range.from) === '\n') &&
        (range.to === doc.length || doc.sliceString(range.to, range.to + 1) === '\n');
      const from = alone && range.from > 0 ? range.from - 1 : range.from;
      const to = alone && range.from === 0 && range.to < doc.length ? range.to + 1 : range.to;
      const next = state.update({ changes: { from, to } }).state;
      const stop = nextStop(next, from, false) ?? nextStop(next, from, true);
      const anchor = typeof stop === 'number' ? stop : from;
      view.dispatch({ changes: { from, to }, selection: { anchor }, scrollIntoView: true, userEvent: 'delete' });
      view.focus();
      return true;
    }
  }
  return false;
};

/**
 * Effect processing plugin for navigation.
 * Handles navigation up/down effects.
 */
const navigationEffectPlugin = EditorView.updateListener.of((update) => {
  const { bookmarks } = update.state.facet(widgetHostFacet);
  update.transactions.forEach((transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(navigatePreviousEffect)) {
        const view = update.view;
        const cursorPos = view.state.doc.lineAt(view.state.selection.main.head).from;
        let widget: { from: number; to: number; tag: string } | null = null;
        const { decorations } = view.state.field(widgetDecorationsField);
        for (const range of decorationSetToArray(decorations)) {
          if (range.from < cursorPos) {
            const tag = range.value.spec.tag;
            if (bookmarks?.includes(tag)) {
              if (!widget || range.from > widget.from) {
                widget = { from: range.from, to: range.to, tag };
              }
            }
          }
        }

        const line = view.state.doc.lineAt(widget?.from ?? 0);
        view.dispatch({
          selection: { anchor: line.from, head: line.from },
          effects: crawlerLineEffect.of({ line: line.number - 1, offset: -16 }),
        });

        continue;
      }

      if (effect.is(navigateNextEffect)) {
        const view = update.view;
        const cursorPos = view.state.doc.lineAt(view.state.selection.main.head).to;
        let widget: { from: number; to: number; tag: string } | null = null;
        const { decorations } = view.state.field(widgetDecorationsField);
        for (const range of decorationSetToArray(decorations)) {
          if (range.from > cursorPos) {
            const tag = range.value.spec.tag;
            if (bookmarks?.includes(tag)) {
              if (!widget || range.from < widget.from) {
                widget = { from: range.from, to: range.to, tag };
              }
            }
          }
        }

        if (widget) {
          const line = view.state.doc.lineAt(widget?.from);
          view.dispatch({
            selection: { anchor: line.to, head: line.to },
            effects: crawlerLineEffect.of({ line: line.number - 1, offset: -16 }),
          });
        } else {
          const line = view.state.doc.lineAt(view.state.doc.length);
          view.dispatch({
            selection: { anchor: line.to, head: line.to },
            effects: crawlerLineEffect.of({ line: line.number - 1, position: 'end' }),
          });
        }

        continue;
      }
    }
  });
});

/**
 * Handles effect that updates widget state.
 */
const widgetUpdatePlugin = ViewPlugin.fromClass(
  class {
    update(update: ViewUpdate) {
      const widgetStateMap = update.state.field(widgetStateMapStateField);
      const { decorations, notifier } = update.state.field(widgetDecorationsField);

      // Prune widgets orphaned by a rebuild (position-keyed ids change when an edit shifts a node).
      if (update.docChanged) {
        const liveIds = new Set<string>();
        for (const range of decorationSetToArray(decorations)) {
          const widget = range.value?.spec?.widget;
          if (widget instanceof StubWidget) {
            liveIds.add(widget.id);
          }
        }
        notifier.reconcile(liveIds);
      }

      // Re-render widgets whose state changed. Widgets not yet mounted pick their state up at mount
      // time instead (see `withCurrentWidgetState`).
      for (const effect of update.transactions.flatMap((tr) => tr.effects)) {
        if (effect.is(widgetUpdateEffect)) {
          notifier.updated(effect.value.id, widgetStateMap[effect.value.id]);
        }
      }
    }
  },
);

/**
 * The shared machinery every matcher extension includes; one instance, so CodeMirror deduplicates it
 * however many matchers a host registers.
 */
export const widgetsCore: Extension = [
  widgetContextStateField,
  widgetStateMapStateField,
  widgetDecorationsField,
  widgetUpdatePlugin,
  parseProgressPlugin,
  navigationEffectPlugin,
  keyHandlers,
  blockFocusKeys,
  scrollJumpMonitor,
];

/** Focuses a field inside a block widget with its whole text selected, so typing replaces it: an input or an editor. */
export const focusBlockField = (element: HTMLElement) => {
  const editor = EditorView.findFromDOM(element);
  if (editor) {
    editor.dispatch({ selection: { anchor: 0, head: editor.state.doc.length } });
    editor.focus();
  } else {
    element.focus();
    element instanceof HTMLInputElement && element.select();
  }
};
