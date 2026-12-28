//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import React, {
  type ComponentProps,
  type ComponentType,
  type PropsWithChildren,
  type ReactNode,
  type Ref,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { type WindowController, type WindowState, useFollow, useWindow, windowRowProps } from '@dxos/react-ui-virtual';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as ScrollContainer from '@dxos/react-ui/ScrollContainer';
import * as Util from '@dxos/react-ui/Util';
import { type Message } from '@dxos/types';
import { type ObjectLinkProps, type ObjectLinkResolver, type WidgetDef, type XmlWidgetRegistry } from '@dxos/ui-editor';

import { type FeedNavigation, useDecorations, useFeedNavigation, useItemSelectionValue } from '../../hooks/index.ts';
import { type FeedModel, type ItemContent, type MessageRenderer, defaultRenderer } from '../../model/index.ts';
import {
  type HighlightRange,
  HtmlBlock,
  MarkdownBlock,
  SelectionGroupContext,
  WidgetScopeProvider,
  WidgetStateProvider,
  createSelectionGroup,
  createWidgetStateStore,
} from '../Block/index.ts';
import { useJumpDetector, usePositionLog } from './position-log.ts';

//
// Context
//

type ScrollAreaRootProps = ComponentProps<typeof ScrollArea.Root>;

const MESSAGE_LIST_NAME = 'MessageList';

/** Per-message chrome (avatar, timestamp, fork/rewind/reply controls), supplied by the host. */
export type MessageChromeProps = PropsWithChildren<{
  message: Message.Message;
  index: number;
  selected: boolean;
  onSelect: (id: string, additive: boolean) => void;
}>;

export type MessageRange = { startIndex: number; endIndex: number };

/**
 * The imperative handle a host outside the feed's context drives the list through — the successor
 * of a document controller, shrunk to what a message-indexed feed needs. Everything else (range,
 * census, debug) is context, read via {@link useMessageList}.
 */
export type MessageListController = {
  model: FeedModel;
  scrollToBottom: (options?: ScrollToOptions) => void;
  scrollToIndex: (index: number, options?: ScrollToOptions) => void;
  /** The one seam every navigation driver shares: toolbar, arrows, rails (SPEC F-3.2). */
  navigation: FeedNavigation;
};

type MessageListContextValue = {
  /** The feed's model: messages, identity, stops, streaming, iteration. The one source (SPEC F-7). */
  model: FeedModel;
  /**
   * The model's rows as of this render: a reorder keeps the model, the count and the mounted range, so without it the
   * viewport would keep rows the window no longer places and its measurement would never settle.
   */
  items: readonly Message.Message[];
  renderer: MessageRenderer;
  registry?: XmlWidgetRegistry;
  /** The block widget for an object embedded as a card (`![label](echo://…)`); the host supplies one that can render a card. */
  objectImage?: WidgetDef<ObjectLinkProps>;
  /** Loads a linked object (`[label](echo://…)`) so its chip leads with the object's icon. */
  resolveObjectLink?: ObjectLinkResolver;
  /** Host extensions every text block mounts with, e.g. link decorations a plugin contributes. */
  extensions?: Extension;
  Chrome: ComponentType<MessageChromeProps>;
  Custom?: ComponentType<{ content: ItemContent & { kind: 'custom' }; message: Message.Message }>;
  debug?: boolean;
  /** The mounted window; `undefined` until the viewport has measured. */
  range?: MessageRange;
  /** Index the reader is on: moved by the arrow keys and by any navigation, tracked while scrolling. */
  currentIndex: number;
  /** Whether the arrow keys move a current message, which the host draws. */
  movesCurrent: boolean;
  /** Whether the reader is resting on the tail — what a scroll-to-bottom affordance hides against. */
  atEnd: boolean;
  /** Whether the list is keeping the tail in view itself; an affordance to return there has no place while it is. */
  following: boolean;
  /** The one seam every navigation driver calls: toolbar, arrows, outline, minimap (SPEC F-3.2). */
  navigation: FeedNavigation;
  /** Rows mounted right now: the window the reader is paying for. */
  mountedRows: number;
  /** Block widgets mounted across every mounted item — what the visible window actually costs. */
  mountedWidgets: number;
  reportWidgets: (id: string, count: number) => void;
  /** Rows that moved on screen against the scroll, counted per animation frame. */
  jumps: { count: number; worst: number };
  /** Rows that moved after being laid out, and windows whose offsets were out of order. */
  shifts: number;
  breaks: number;
  resetShifts: () => void;
  /** The element holding the mounted rows, which is what gets measured. */
  windowRef: React.RefObject<HTMLDivElement | null>;
  /** Absolute position of the first mounted row: what that element is translated by (§7). */
  offset: number;
  /** Extent of the whole document, reserved space included — what the thumb is scaled against. */
  sizerExtent: number;
  first: number;
  last: number;
  /** The scrolling element, once mounted. */
  viewport: HTMLElement | null;
  setViewport: (viewport: HTMLElement | null) => void;
  /** How many times the model has said this message changed in place. */
  revisionOf: (id: string) => number;
  scrollToIndex: (index: number, options?: ScrollToOptions) => void;
  scrollToBottom: (options?: ScrollToOptions) => void;
};

export type ScrollToOptions = {
  /** The alignments the virtualizer honours; centering is a host concern it does not have. */
  align?: 'start' | 'end';
  behavior?: 'auto' | 'smooth';
};

const [MessageListProvider, useMessageListContext] = Hooks.createContext<MessageListContextValue>(MESSAGE_LIST_NAME);

/**
 * What an item renders with — split from the list's context because that one changes on every
 * scroll (range, offset, cursor), and a consumer re-renders whenever its context does: every mounted
 * row would be rebuilt per frame of a scroll that moved none of them.
 */
type MessageListItemContextValue = Pick<
  MessageListContextValue,
  | 'model'
  | 'renderer'
  | 'registry'
  | 'objectImage'
  | 'resolveObjectLink'
  | 'extensions'
  | 'Custom'
  | 'debug'
  | 'reportWidgets'
>;

const [MessageListItemProvider, useMessageListItemContext] =
  Hooks.createContext<MessageListItemContextValue>(MESSAGE_LIST_NAME);

/**
 * The list's state and scroll controls, for parts that live outside the viewport — a toolbar's
 * find-next, a statusbar's range readout.
 */
export const useMessageList = (consumerName = 'useMessageList') => {
  const {
    range,
    currentIndex,
    atEnd,
    following,
    navigation,
    mountedRows,
    mountedWidgets,
    jumps,
    shifts,
    breaks,
    resetShifts,
    model,
    scrollToIndex,
    scrollToBottom,
  } = useMessageListContext(consumerName);
  return {
    range,
    currentIndex,
    atEnd,
    following,
    navigation,
    mountedRows,
    mountedWidgets,
    jumps,
    shifts,
    breaks,
    resetShifts,
    model,
    count: model.count,
    scrollToIndex,
    scrollToBottom,
  };
};

//
// Root
//

export type MessageListRootProps = PropsWithChildren<{
  /**
   * The feed's model (SPEC F-7): messages and identity, the stops policy, the streaming tail, and
   * iteration (`loadBefore`/`loadAfter`, consumed when the window reaches an edge). `fromMessages`
   * adapts a plain array; ECHO/queue bindings adapt outside this package.
   *
   * What is NOT here, deliberately: search hits (decorations — `DecorationsProvider` + an item's
   * `useDecorations`), selection (`ItemSelectionProvider` + `useItemSelection`), `streamingId` and
   * `isAnchor` (model concerns). The list neither knows nor routes cross-cutting per-item data.
   */
  model: FeedModel;
  renderer?: MessageRenderer;
  registry?: XmlWidgetRegistry;
  /** The block widget for an object embedded as a card (`![label](echo://…)`). */
  objectImage?: WidgetDef<ObjectLinkProps>;
  /** Loads a linked object (`[label](echo://…)`) so its chip leads with the object's icon. */
  resolveObjectLink?: ObjectLinkResolver;
  /** Host extensions every text block mounts with; keep the identity stable, a new one remounts every block. */
  extensions?: Extension;
  /**
   * Chrome wrapper; receives the item as `children`. Defaults to a bare frame.
   * Chrome must be layout-stable: a control that changes a row's height on hover or focus
   * re-triggers measurement, and a pointer travelling down the list mid-scroll then shifts every
   * row below it. Toggle such affordances with opacity, or take them out of flow.
   */
  Chrome?: ComponentType<MessageChromeProps>;
  /**
   * Renders a `custom` item. The engine's own kinds are documents — markdown in CodeMirror, HTML —
   * and both build their content asynchronously enough to be measured wrong once. A host component
   * whose height is settled at first paint is the control case: if a feed of those still moves, the
   * fault is the list; if it does not, the fault is in what the item is building.
   */
  Custom?: ComponentType<{ content: ItemContent & { kind: 'custom' }; message: Message.Message }>;
  /**
   * Outline each item and the blocks inside it, so what the layout is measuring is visible.
   */
  debug?: boolean;
  /**
   * Estimated row height before measurement. A function is worth supplying whenever the feed's
   * rows differ widely — a one-line prompt beside a long answer — because a single number is wrong
   * for both.
   */
  estimateSize?: number | ((message: Message.Message, index: number) => number);
  /**
   * Pin to the bottom as messages arrive, and as a streaming message grows (chat behaviour).
   */
  stickyBottom?: boolean;
  /**
   * What a pinned reader follows. `content` is growth just after the model changed, so a disclosure opened near the tail
   * does not move under the reader; `any` is every growth, for rows that only grow by loading (an image). @default 'content'
   */
  followGrowth?: 'content' | 'any';
  /** Where rows that do not fill the viewport sit: `end` rests them on its foot, as in a chat. @default 'start' */
  anchor?: 'start' | 'end';
  /**
   * Blank lines kept below the last row, part of the resting view: the tail sits that much clear
   * of the viewport's end (breathing room above a composer). A constant number in the sizer —
   * lines × the viewport's line-height — not a mode the list has (§7).
   */
  tailLines?: number;
  overscan?: number;
  onRangeChange?: (range: MessageRange) => void;
  /** Id of the message the arrow keys are on, while they move between messages; the host draws it. */
  current?: string;
  /**
   * Makes the arrow keys move `current` from message to message, scrolling only to keep it in view; without it they
   * scroll the list a message at a time. A pressed message becomes the current one too. Called without an id when the keyboard leaves the list.
   */
  onCurrentChange?: (id: string | undefined) => void;
  /** Published once the list is wired; for hosts composing chrome outside the feed's context. */
  controllerRef?: Ref<MessageListController>;
}>;

const DefaultChrome = ({ children }: MessageChromeProps) => <>{children}</>;

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));

/** Kept clear above the current message, so that it is not under the top `Fade`. */
const CURRENT_MARGIN = 64;

/** Row height assumed before anything has been measured. */
const DEFAULT_ESTIMATE = 120;

/**
 * Headless root of a feed: owns the placement, the selection group and the model-to-item mapping.
 * Renders no DOM of its own, so a toolbar or statusbar that reads its state can sit outside the
 * scroll container — the scrolling part is `MessageList.Viewport`.
 */
const MessageListRoot = ({
  children,
  model,
  renderer = defaultRenderer,
  registry,
  objectImage,
  resolveObjectLink,
  extensions,
  Chrome = DefaultChrome,
  Custom,
  debug,
  estimateSize = DEFAULT_ESTIMATE,
  stickyBottom = false,
  followGrowth = 'content',
  anchor = 'start',
  tailLines = 0,
  overscan = 8,
  onRangeChange,
  current,
  onCurrentChange,
  controllerRef,
}: MessageListRootProps) => {
  // Owned here so it outlives every row: a widget's state must survive its row being destroyed.
  const widgetStore = useMemo(createWidgetStateStore, []);

  const [viewport, setViewportState] = useState<HTMLElement | null>(null);
  // The same element as a ref, because the placement is bound to an element rather than to a render.
  const scrollerRef = useRef<HTMLElement | null>(null);
  const setViewport = useCallback((element: HTMLElement | null) => {
    scrollerRef.current = element;
    setViewportState(element);
  }, []);

  const [range, setRange] = useState<MessageRange | undefined>(undefined);
  const [mounted, setMounted] = useState(0);

  // One number standing in for the caller's estimate wherever a single value is needed, since a
  // per-row estimator answers about a row and not about the feed.
  const nominalSize = typeof estimateSize === 'number' ? estimateSize : DEFAULT_ESTIMATE;

  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIndexRef = useRef(0);
  const setCurrent = useCallback((index: number) => {
    currentIndexRef.current = index;
    setCurrentIndex(index);
  }, []);

  // Widget census, kept per item so an item that unmounts takes its own widgets out of the total.
  // Batched into state rather than counted on every report: a scroll mounts and unmounts several
  // items per frame, and a readout is not worth a render each.
  const widgetCounts = useRef(new Map<string, number>());
  const [mountedWidgets, setMountedWidgets] = useState(0);
  const reportWidgets = useCallback((id: string, count: number) => {
    if (count) {
      widgetCounts.current.set(id, count);
    } else {
      widgetCounts.current.delete(id);
    }

    setMountedWidgets([...widgetCounts.current.values()].reduce((total, value) => total + value, 0));
  }, []);

  // What the host says, and nothing else.
  //
  // There is no running average here and no re-base built on one. Both existed because the old
  // engine could only revise the rows below the last one it had measured, so a feed opened at its
  // tail kept a document sized by the opening guess and had to be rebuilt from the top to correct
  // it — which moved every offset in the list at once. A measurement is kept against the row's id
  // and consulted from the anchor, so a wrong estimate is wrong only for rows nobody has seen (§8).
  const extents = useMemo(
    () => ({
      of: (index: number) => {
        const message = model.at(index);
        return typeof estimateSize === 'function' && message ? estimateSize(message, index) : nominalSize;
      },
    }),
    [model, estimateSize, nominalSize],
  );

  // A constant input to the sizer: lines × the viewport's line-height, read once per mount. The
  // previous design derived a viewport-sized reserve from the tail's measured extents (so the last
  // prompt could reach the top), which was several moving parts — measurements, the stops policy,
  // a freshness freeze — and never reliable. A constant cannot oscillate.
  const [reserve, setReserve] = useState(0);
  useEffect(() => {
    if (!viewport || !tailLines) {
      setReserve(0);
      return;
    }

    const lineHeight = parseFloat(getComputedStyle(viewport).lineHeight) || 24;
    setReserve(Math.round(tailLines * lineHeight));
  }, [viewport, tailLines]);

  const controller = useRef<WindowController>(null);
  const onWindowChange = useCallback(
    (state: WindowState) => {
      const next = state.count ? { startIndex: state.visible.first, endIndex: state.visible.last } : undefined;
      setRange(next);
      setMounted(state.mounted.last - state.mounted.first + 1);
      if (next) {
        onRangeChange?.(next);
        // The cursor is the row at the top of the viewport, derived from the scroll and never set
        // alongside it. That is what makes a press always move: the row containing the offset is the
        // one the stop above begins strictly higher than, and the stop below strictly lower.
        setCurrent(next.startIndex);

        // Iteration is the model's (SPEC F-7.2): the window reaching an edge asks it for more, the
        // page arrives as a prepend the anchor is told about, and nothing on screen moves. The model
        // serializes and drains, so asking every commit costs nothing once the source is done.
        if (next.startIndex === 0) {
          void model.more('start');
        }
        if (next.endIndex >= model.count - 1) {
          void model.more('end');
        }
      }
    },
    [onRangeChange, setCurrent, model],
  );

  // The model *is* the window's model: FeedModel satisfies the structural contract, so there is no
  // adapter and no second copy of the truth.
  const { placement, windowRef, offset, sizerExtent, first, last } = useWindow({
    scrollerRef,
    model,
    extents,
    overscan,
    reserve,
    onChange: onWindowChange,
    controllerRef: controller,
  });

  // Drawn only: the placement keeps row 0 at zero, and the slack is gone before there is anything to scroll.
  const slack = anchor === 'end' ? Math.max(0, placement.viewport - sizerExtent) : 0;

  // When the content last actually changed, as against merely re-measured: what the follow is
  // allowed to chase (a toggle near the tail grows the document too, and is the reader's business).
  const changedAtRef = useRef(performance.now());
  useEffect(() => model.subscribe(() => (changedAtRef.current = performance.now())), [model]);

  // Per-message revision, bumped when the model says a message changed in place: a streamed message
  // keeps its identity, so a memoized row cannot tell it changed from the message alone.
  const revisions = useRef(new Map<string, number>());
  // The context republishes only when a value it carries changes, so the viewport (and the rows it
  // passes revisions to) re-renders on an in-place change only if `revisionOf` changes with it.
  const [revisionsVersion, setRevisionsVersion] = useState(0);
  useEffect(
    () =>
      model.subscribe(({ updated }) => {
        if (!updated?.length) {
          return;
        }
        for (const id of updated) {
          revisions.current.set(id, (revisions.current.get(id) ?? 0) + 1);
        }
        setRevisionsVersion((version) => version + 1);
      }),
    [model],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const revisionOf = useCallback((id: string) => revisions.current.get(id) ?? 0, [revisionsVersion]);

  // The follow is an aspect the host composes, not part of the window (SPEC §Aspects) — the intent,
  // its withdrawal by a backwards scroll, and the glide all live there.
  const follow = useFollow({
    scrollerRef,
    placement,
    extent: sizerExtent,
    count: model.count,
    reserve,
    enabled: stickyBottom,
    changedAt: followGrowth === 'content' ? () => changedAtRef.current : undefined,
  });

  // What a reader would call flicker: a row moving on screen by more than the scroll moved, sampled
  // once per frame so the reading is of what was painted. Only while debugging — it reads every
  // mounted row's box every frame.
  const jumps = useJumpDetector(viewport, debug);

  // Where each row was placed, and whether it stayed there.
  const { shifts, breaks, trace: shiftTrace, record: recordPositions, reset: resetShifts } = usePositionLog();
  useEffect(() => {
    const rows = [];
    for (let index = first; index <= last; index++) {
      rows.push({ key: model.getId(index), index, start: placement.positionOf(index) });
    }

    // The offset the layout was computed against, not the element's current `scrollTop`: reading the
    // DOM here samples a scroll that has moved on since, and every row then looks displaced by
    // exactly one frame of travel.
    recordPositions(rows, { scrollOffset: placement.scroll });
  }, [first, last, offset, sizerExtent, model, placement, recordPositions]);

  const scrollToIndex = useCallback(
    (index: number, { align = 'start', behavior = 'auto' }: ScrollToOptions = {}) => {
      // Before the write, not via the scroll event it raises: asking to be somewhere answers "do
      // you want the tail?", and the correction effect must not get a word in first.
      follow.onNavigate(index);
      controller.current?.scrollToIndex(index, align, behavior);
    },
    [follow],
  );

  const scrollToBottom = useCallback(
    (options?: ScrollToOptions) => {
      if (!model.count) {
        return;
      }

      // Already at rest: arm the follow and do nothing else — the jump re-anchors from estimates,
      // which visibly moves a reader who has not moved (seen on submit while pinned).
      const scroller = scrollerRef.current;
      if (scroller && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 32) {
        follow.pin();
        return;
      }

      // The end includes the reserve: the tail rests its tail-lines clear of the viewport's edge.
      scrollToIndex(model.count - 1, { align: 'end', ...options });
    },
    [scrollToIndex, model, follow],
  );

  useEffect(() => {
    if (viewport) {
      // Why the list is where it is, readable from the console as `$0.__feed`.
      (viewport as any).__feed = {
        placement,
        get layout() {
          return placement.layout();
        },
        get shifted() {
          return { shifts, breaks, recent: shiftTrace.current };
        },
      };
    }
  }, [viewport, placement, shifts, breaks, shiftTrace]);

  // The one seam every driver calls (SPEC F-3.2): the toolbar's buttons, the arrows below, and the
  // rails all step through this, over the stops the model's policy names (SPEC F-3.1).
  const navigation = useFeedNavigation({
    controller,
    stops: () => model.stops(),
    current: () => currentIndexRef.current,
    count: () => model.count,
    // The follow scrolls only while content arrives AND the reader is pinned to the bottom;
    // navigating anywhere but the last row un-pins, before the jump's own scroll event fires.
    onNavigate: follow.onNavigate,
  });

  const currentRef = Hooks.useDynamicRef(current);
  const onCurrentChangeRef = Hooks.useDynamicRef(onCurrentChange);
  const movesCurrent = !!onCurrentChange;
  const stepCurrent = useCallback(
    (delta: number) => {
      const scroller = scrollerRef.current;
      const rows = Array.from(windowRef.current?.children ?? []).filter((row) => row instanceof HTMLElement);
      if (!scroller || !rows.length) {
        return;
      }

      const bounds = scroller.getBoundingClientRect();
      const start = bounds.top + (scroller.scrollTop > 0 ? CURRENT_MARGIN : 0);
      const at = rows.findIndex((row) => row.dataset.objectId === currentRef.current);
      const visible = rows.filter((row) => {
        const { top, bottom, height } = row.getBoundingClientRect();
        return height > 0 && bottom > start && top < bounds.bottom;
      });
      // Past an empty row, which draws nothing to be on; with no current message in reach, from what the reader sees.
      const next =
        at === -1
          ? visible.at(delta > 0 ? 0 : -1)
          : (delta > 0 ? rows.slice(at + 1) : rows.slice(0, at).reverse()).find((row) => row.offsetHeight > 0);
      const move = (id: string) => {
        // Before the host renders it, since a repeating key outruns the render.
        currentRef.current = id;
        onCurrentChangeRef.current?.(id);
      };
      if (!next) {
        // A repeating key also outruns the glide, to rows that are not mounted yet.
        const index = Number(rows[at]?.dataset.index) + delta;
        if (at !== -1 && index >= 0 && index < model.count) {
          move(model.getId(index));
          scrollToIndex(index, { align: delta > 0 ? 'end' : 'start' });
        }
        return;
      }

      move(next.dataset.objectId ?? '');
      const { top, bottom } = next.getBoundingClientRect();
      const offset =
        top < start
          ? top - bounds.top - CURRENT_MARGIN
          : bottom > bounds.bottom
            ? Math.min(bottom - bounds.bottom, top - bounds.top - CURRENT_MARGIN)
            : 0;
      if (offset) {
        follow.onNavigate(Number(next.dataset.index));
        scroller.scrollBy({ top: offset, behavior: 'smooth' });
      }
    },
    [model, follow, scrollToIndex, currentRef, onCurrentChangeRef],
  );

  // Arrow keys move by message, not by line: a plain arrow steps the cursor to the adjacent message
  // and Cmd/Ctrl + Arrow jumps to the first or last.
  //
  // Bound imperatively to the viewport element (rather than as a React prop) because
  // `ScrollArea.Viewport` narrows its props to the slottable set, and wrapping it in a focusable div
  // would insert a box into the height chain.
  useEffect(() => {
    if (!viewport) {
      return;
    }

    // The items are non-editable, so nothing inside the list takes focus on its own; the viewport
    // has to be focusable for the keymap to have somewhere to land.
    viewport.tabIndex = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      // In a field inside a row (a form in an object's card) the arrows move the caret.
      if (event.altKey || event.shiftKey || isTextField(event.target)) {
        return;
      }

      const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (!delta) {
        return;
      }

      event.preventDefault();
      if (event.metaKey || event.ctrlKey) {
        if (delta > 0) {
          navigation.last();
        } else {
          navigation.first();
        }
        if (model.count) {
          onCurrentChangeRef.current?.(model.getId(delta > 0 ? model.count - 1 : 0));
        }
        return;
      }

      if (movesCurrent) {
        stepCurrent(delta);
      } else {
        navigation.step(delta);
      }
    };
    const onFocusOut = ({ relatedTarget }: FocusEvent) => {
      if (!(relatedTarget instanceof Node && viewport.contains(relatedTarget))) {
        onCurrentChangeRef.current?.(undefined);
      }
    };

    const onMouseDown = ({ target, button }: MouseEvent) => {
      if (!movesCurrent || button !== 0 || !(target instanceof Element) || target.closest('button, a')) {
        return;
      }

      const id = target.closest<HTMLElement>('[role="listitem"]')?.dataset.objectId;
      if (id) {
        // A read-only editor in a message prevents the default, which would have focused the list.
        if (!viewport.contains(document.activeElement)) {
          viewport.focus({ preventScroll: true });
        }
        onCurrentChangeRef.current?.(id);
      }
    };

    viewport.addEventListener('mousedown', onMouseDown);
    viewport.addEventListener('keydown', onKeyDown);
    viewport.addEventListener('focusout', onFocusOut);
    return () => {
      viewport.removeEventListener('mousedown', onMouseDown);
      viewport.removeEventListener('keydown', onKeyDown);
      viewport.removeEventListener('focusout', onFocusOut);
    };
  }, [viewport, navigation, model, movesCurrent, stepCurrent, onCurrentChangeRef]);

  // The feed has one selection even though it has many editors; the group is what enforces that.
  const selectionGroup = useMemo(createSelectionGroup, []);

  // The parts are stable identities, so this republishes only when the model itself is replaced.
  useEffect(() => {
    Hooks.setRef(controllerRef, { model, scrollToBottom, scrollToIndex, navigation });
    return () => {
      Hooks.setRef(controllerRef, null);
    };
  }, [controllerRef, model, scrollToBottom, scrollToIndex, navigation]);

  return (
    <SelectionGroupContext.Provider value={selectionGroup}>
      <WidgetStateProvider store={widgetStore}>
        <MessageListProvider
          model={model}
          items={model.items}
          renderer={renderer}
          registry={registry}
          objectImage={objectImage}
          resolveObjectLink={resolveObjectLink}
          extensions={extensions}
          Chrome={Chrome}
          Custom={Custom}
          debug={debug}
          range={range}
          currentIndex={currentIndex}
          movesCurrent={movesCurrent}
          atEnd={follow.atEnd}
          following={follow.following}
          navigation={navigation}
          mountedRows={mounted}
          mountedWidgets={mountedWidgets}
          reportWidgets={reportWidgets}
          jumps={jumps}
          shifts={shifts}
          breaks={breaks}
          resetShifts={resetShifts}
          windowRef={windowRef}
          offset={offset + slack}
          sizerExtent={sizerExtent}
          first={first}
          last={last}
          viewport={viewport}
          setViewport={setViewport}
          revisionOf={revisionOf}
          scrollToIndex={scrollToIndex}
          scrollToBottom={scrollToBottom}
        >
          <MessageListItemProvider
            model={model}
            renderer={renderer}
            registry={registry}
            objectImage={objectImage}
            resolveObjectLink={resolveObjectLink}
            extensions={extensions}
            Custom={Custom}
            debug={debug}
            reportWidgets={reportWidgets}
          >
            {children}
          </MessageListItemProvider>
        </MessageListProvider>
      </WidgetStateProvider>
    </SelectionGroupContext.Provider>
  );
};

MessageListRoot.displayName = 'MessageList.Root';

//
// Viewport
//

const MESSAGE_LIST_VIEWPORT_NAME = 'MessageList.Viewport';

type MessageListViewportExtra = Pick<ScrollAreaRootProps, 'autoHide' | 'native' | 'scrollbars'> & {
  /** Inline gutter of each row, as a page Container's; `none` for rows that bring their own. */
  gutter?: 'none' | 'sm' | 'md' | 'lg';
  /**
   * Chrome pinned over the scroller — a scroll-to-bottom pill, a "new messages" badge.
   *
   * Mounted inside `ScrollArea.Root` because it is positioned and does not scroll, so nothing has
   * to enter the flex-height chain the placement measures.
   */
  overlay?: ReactNode;
};

/**
 * The scroll container and the mounted window of rows.
 *
 * Scrolling belongs to `ScrollArea`, which owns the overlay thumbs and the padding tokens; the
 * placement needs only the element being scrolled, which `ScrollArea.Viewport` publishes.
 */
/**
 * Whether a message renders to nothing under the current renderer — e.g. a stats-only turn, whose
 * block the renderer deliberately maps to no output. The message stays in the model (identity,
 * stops, search all see it); only its chrome is withheld, so the reader is not shown an empty row
 * with a toolbar.
 */
const isEmptyContent = (content: ItemContent, hasCustomRenderer: boolean): boolean =>
  (content.kind === 'markdown' && !content.text.trim()) ||
  (content.kind === 'html' && !content.html.trim()) ||
  (content.kind === 'custom' && !hasCustomRenderer);

const MessageListViewport = Util.composable<HTMLDivElement, MessageListViewportExtra>(
  ({ autoHide, native, scrollbars, gutter = 'md', overlay, ...props }, forwardedRef) => {
    const {
      model,
      renderer,
      Chrome,
      Custom,
      windowRef,
      offset,
      sizerExtent,
      first,
      last,
      setViewport,
      revisionOf,
      movesCurrent,
    } = useMessageListContext(MESSAGE_LIST_VIEWPORT_NAME);
    // The value once, per-row state derived: hooks do not run in loops, and the row loop below is
    // one. Item-shaped chrome uses `useItemSelection(id)` instead.
    const { selectedIds, onSelect } = useItemSelectionValue();

    const handleViewportRef = useCallback(
      (element: HTMLDivElement | null) => {
        setViewport(element);
        Hooks.setRef(forwardedRef, element);
      },
      [setViewport, forwardedRef],
    );

    // Stable, so a memoized row is not re-rendered for a callback that is new only by identity.
    const onSelectRef = useRef(onSelect);
    onSelectRef.current = onSelect;
    const handleSelect = useCallback((id: string, additive: boolean) => onSelectRef.current?.(id, additive), []);

    const rows = [];
    for (let index = first; index <= last; index++) {
      const message = model.at(index);
      if (!message) {
        continue;
      }

      rows.push(
        <MessageListRow
          key={message.id}
          message={message}
          revision={revisionOf(message.id)}
          index={index}
          selected={selectedIds?.has(message.id) ?? false}
          gutter={gutter}
          Chrome={Chrome}
          onSelect={handleSelect}
        />,
      );
    }

    return (
      <ScrollArea.Root
        {...Util.composableProps(props)}
        orientation='vertical'
        autoHide={autoHide}
        native={native}
        scrollbars={scrollbars}
      >
        <ScrollArea.Viewport
          data-testid='feed.viewport'
          // Off deliberately: the browser adjusting the scroll as well would be a second party
          // anchoring the same thing, and the defect this design exists to remove is exactly that.
          style={{ position: 'relative', overflowAnchor: 'none' }}
          // The current message shows where the keyboard is; without one, the ring does.
          classNames={movesCurrent ? 'outline-none' : undefined}
          ref={handleViewportRef}
        >
          {/* Holds no rows: it exists only to give the thumb something to measure. */}
          <div style={{ height: sizerExtent }} data-testid='feed.sizer' />
          <div
            ref={windowRef}
            // The rows are capped here and not the scroller, so the margins scroll and the thumb is at the outer edge.
            className='absolute top-0 inset-x-0 flex flex-col dx-document'
            style={{ transform: `translateY(${offset}px)` }}
            role='list'
            data-testid='feed.window'
          >
            {rows}
          </div>
        </ScrollArea.Viewport>
        {overlay}
      </ScrollArea.Root>
    );
  },
);

MessageListViewport.displayName = MESSAGE_LIST_VIEWPORT_NAME;

//
// Row
//

const MESSAGE_LIST_ROW_NAME = 'MessageList.Row';

type MessageListRowProps = {
  message: Message.Message;
  /** Stands in for the message's content: it changes when the model says the message changed in place. */
  revision: number;
  index: number;
  selected: boolean;
  gutter: MessageListViewportExtra['gutter'];
  Chrome: ComponentType<MessageChromeProps>;
  onSelect: (id: string, additive: boolean) => void;
};

/**
 * One mounted row. Memoized because the window re-renders on every scroll event and after every
 * measurement, and nothing in a row depends on where the window is — only on its own props.
 */
const MessageListRow = memo(({ message, index, selected, gutter, Chrome, onSelect }: MessageListRowProps) => {
  // Opted out of the React Compiler: `memo` already re-renders this row when its revision changes,
  // and a compiled cache of the item element keyed on the message would skip the item anyway.
  'use no memo';
  const { renderer, Custom } = useMessageListItemContext(MESSAGE_LIST_ROW_NAME);
  // Rendered here and not by the viewport, which renders on every scroll event.
  const content = renderer(message);
  // The row div always exists — the measurement pass walks the window's children by index —
  // but an empty render mounts no chrome inside it, so it measures at zero and takes no space.
  const empty = isEmptyContent(content, Boolean(Custom));
  return (
    // Unpositioned, and that is the point. A row that changes extent reflows the ones after it,
    // in the browser, in the same frame; placing each row ourselves meant re-placing every row
    // below it on every frame of the change — 177 re-placements for one disclosure opening (§6).
    <div role='listitem' data-object-id={message.id} {...windowRowProps(index, message.id)}>
      {!empty && (
        <Layout.Container gutter={gutter}>
          {/* The widgets' query container: it must be an element whose width is definite, since
            containment stops a descendant's content sizing it (a prompt's bubble collapses). */}
          <div className='dx-container-type-inline-size'>
            <Chrome message={message} index={index} selected={selected} onSelect={onSelect}>
              <MessageListItem message={message} content={content} />
            </Chrome>
          </div>
        </Layout.Container>
      )}
    </div>
  );
});

MessageListRow.displayName = MESSAGE_LIST_ROW_NAME;

//
// Item
//

const MESSAGE_LIST_ITEM_NAME = 'MessageList.Item';

type MessageListItemExtra = {
  message: Message.Message;
  /** What the renderer made of the message, when the caller already has it. */
  content?: ItemContent;
};

/**
 * One message, rendered by the kind its renderer resolves. Exposed so a host can render a message
 * outside the scrolling window — a pinned message, a preview — through the same path.
 */
const MessageListItem = Util.composable<HTMLDivElement, MessageListItemExtra>(
  ({ message, content: rendered, ...props }, forwardedRef) => {
    // Opted out of the React Compiler: it would cache `renderer(message)` on the message's identity,
    // which an in-place change (a streamed chunk, an answered request) keeps.
    'use no memo';
    const { model, renderer, registry, objectImage, resolveObjectLink, extensions, Custom, debug, reportWidgets } =
      useMessageListItemContext(MESSAGE_LIST_ITEM_NAME);
    const content = rendered ?? renderer(message);
    // The item asks for its own cross-cutting data by id (SPEC §Aspects); the list never routed it.
    const decorations = useDecorations(message.id);
    const hits = useMemo<HighlightRange[] | undefined>(
      () =>
        decorations.length
          ? decorations.map(({ range }) => [range.offset, range.offset + range.length] as HighlightRange)
          : undefined,
      [decorations],
    );
    const handleWidgetsChange = useCallback(
      (count: number) => reportWidgets(message.id, count),
      [reportWidgets, message.id],
    );

    return (
      // The outlines are the item and the block-level children of its document — which is exactly what
      // the virtualizer measures and what a widget's late paint changes.
      <div
        {...Util.composableProps(props, {
          classNames: debug
            ? 'outline outline-1 outline-dashed outline-primary-500/50 [&_.cm-content>*]:outline [&_.cm-content>*]:outline-1 [&_.cm-content>*]:outline-dashed [&_.cm-content>*]:outline-neutral-500/40'
            : undefined,
        })}
        ref={forwardedRef}
      >
        {content.kind === 'markdown' && (
          <WidgetScopeProvider scope={message.id}>
            <MarkdownBlock
              text={content.text}
              data={content.data}
              // The typewriter runs only for the tail the model says is streaming; every other
              // change (an edit, a view switch) lands atomically.
              stream={model.streamingId === message.id}
              registry={registry}
              objectImage={objectImage}
              resolveObjectLink={resolveObjectLink}
              extensions={extensions}
              hits={hits}
              onWidgetsChange={handleWidgetsChange}
            />
          </WidgetScopeProvider>
        )}
        {content.kind === 'html' && <HtmlBlock html={content.html} />}
        {content.kind === 'custom' && Custom && <Custom content={content} message={message} />}
      </div>
    );
  },
);

MessageListItem.displayName = MESSAGE_LIST_ITEM_NAME;

//
// ScrollToBottom
//

const MESSAGE_LIST_SCROLL_TO_BOTTOM_NAME = 'MessageList.ScrollToBottom';

type MessageListScrollToBottomProps = {
  'label': string;
  'data-testid'?: string;
};

/**
 * Returns the reader to the tail, and re-arms the follow with it (`scrollToBottom` does both). For the viewport's
 * `overlay`.
 *
 * Hidden by opacity rather than unmounted, because a control leaving the layout would move the
 * scroller's own box — which the placement measures; `disabled` and `aria-hidden` then keep the
 * invisible button out of the focus order and off the accessibility tree.
 */
const MessageListScrollToBottom = ({ label, 'data-testid': testId }: MessageListScrollToBottomProps) => {
  const { atEnd, following, scrollToBottom } = useMessageList(MESSAGE_LIST_SCROLL_TO_BOTTOM_NAME);
  // Hidden while the list follows the tail itself: a streaming turn outruns the glide a frame at a
  // time, and `atEnd` alone would blink the button through every response.
  const hidden = atEnd || following;

  return (
    <Button.Root
      variant='primary'
      icon='ph--arrow-line-down--regular'
      iconOnly
      size='lg'
      label={label}
      disabled={hidden}
      aria-hidden={hidden}
      classNames={[
        'absolute bottom-2 left-1/2 -translate-x-1/2 z-10 transition-opacity duration-300',
        hidden && 'opacity-0 pointer-events-none',
      ]}
      data-testid={testId}
      onClick={() => scrollToBottom({ behavior: 'smooth' })}
    />
  );
};

MessageListScrollToBottom.displayName = MESSAGE_LIST_SCROLL_TO_BOTTOM_NAME;

//
// Fade
//

const MESSAGE_LIST_FADE_NAME = 'MessageList.Fade';

type MessageListFadeProps = Pick<ScrollContainer.FadeProps, 'classNames'>;

/** Fades the messages out under the top edge while there are more above it. For the viewport's `overlay`. */
const MessageListFade = ({ classNames }: MessageListFadeProps) => {
  const { viewport } = useMessageListContext(MESSAGE_LIST_FADE_NAME);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!viewport) {
      return;
    }

    const measure = () => setVisible(viewport.scrollTop > 0);
    measure();
    viewport.addEventListener('scroll', measure, { passive: true });
    return () => viewport.removeEventListener('scroll', measure);
  }, [viewport]);

  return <ScrollContainer.Fade visible={visible} classNames={classNames} />;
};

MessageListFade.displayName = MESSAGE_LIST_FADE_NAME;

//
// Nav
//

const MESSAGE_LIST_NAV_NAME = 'MessageList.Nav';

type MessageListNavExtra = {
  /** Render the jump-to-ends buttons as well as the steppers. @default true */
  ends?: boolean;
};

/**
 * The step and jump controls, on the same seam as the arrow keys and the rails (SPEC F-3.2), so a
 * reader who switches between them does not change places. Lives outside the viewport — Root is
 * headless precisely so chrome like this can sit in a toolbar.
 *
 * While any of its buttons has focus, ArrowUp/Down step and Meta(Ctrl)+Arrow jumps to the ends —
 * the same keymap the viewport itself carries, so focus landing on the toolbar does not change
 * what the keys mean.
 */
const MessageListNav = Util.composable<HTMLDivElement, MessageListNavExtra>(
  ({ ends = true, ...props }, forwardedRef) => {
    const { navigation } = useMessageListContext(MESSAGE_LIST_NAV_NAME);

    const onKeyDown = useCallback(
      (event: React.KeyboardEvent) => {
        const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        if (!delta || event.altKey || event.shiftKey) {
          return;
        }

        event.preventDefault();
        if (event.metaKey || event.ctrlKey) {
          if (delta > 0) {
            navigation.last();
          } else {
            navigation.first();
          }
          return;
        }

        navigation.step(delta);
      },
      [navigation],
    );

    return (
      <div role='group' {...Util.composableProps(props)} onKeyDown={onKeyDown} ref={forwardedRef}>
        {ends && (
          <Button.Root
            icon='ph--arrow-line-up--regular'
            iconOnly
            label='First message'
            variant='ghost'
            data-testid='feed.nav.top'
            onClick={() => navigation.first()}
          />
        )}
        <Button.Root
          icon='ph--caret-up--regular'
          iconOnly
          label='Previous message'
          variant='ghost'
          data-testid='feed.nav.back'
          onClick={() => navigation.step(-1)}
        />
        <Button.Root
          icon='ph--caret-down--regular'
          iconOnly
          label='Next message'
          variant='ghost'
          data-testid='feed.nav.forward'
          onClick={() => navigation.step(1)}
        />
        {ends && (
          <Button.Root
            icon='ph--arrow-line-down--regular'
            iconOnly
            label='Last message'
            variant='ghost'
            data-testid='feed.nav.bottom'
            onClick={() => navigation.last()}
          />
        )}
      </div>
    );
  },
);

MessageListNav.displayName = MESSAGE_LIST_NAV_NAME;

//
// MessageList
//

export const MessageList = {
  Root: MessageListRoot,
  Viewport: MessageListViewport,
  Item: MessageListItem,
  Nav: MessageListNav,
  ScrollToBottom: MessageListScrollToBottom,
  Fade: MessageListFade,
};

export type {
  MessageListFadeProps,
  MessageListItemExtra as MessageListItemProps,
  MessageListNavExtra as MessageListNavProps,
  MessageListViewportExtra as MessageListViewportProps,
};
