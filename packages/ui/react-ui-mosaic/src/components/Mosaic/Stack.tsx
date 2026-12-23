//
// Copyright 2026 DXOS.org
//

import { type ReactVirtualizerOptions, type Virtualizer, useVirtualizer } from '@tanstack/react-virtual';
import React, {
  type FC,
  Fragment,
  type ReactElement,
  type Ref,
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';

import { invariant } from '@dxos/invariant';
import { useComposedRefs } from '@dxos/react-hooks';
import { type GetId } from '@dxos/react-ui-dnd';
import type * as Focus from '@dxos/react-ui/Focus';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';
import { type Axis } from '@dxos/ui-types';

import {
  type VirtualizerPaginationController,
  useVirtualizerPagination,
} from '../../hooks/useVirtualizerPagination.ts';
import { useVisibleItems } from '../../hooks/useVisibleItems.ts';
import { useMosaicContainerContext } from './MosaicContainerContext.ts';
import { MosaicPlaceholder, type MosaicPlaceholderProps } from './Placeholder.tsx';
import { styles } from './styles.ts';
import { type MosaicTileProps } from './Tile.tsx';

//
// Mosaic Drag-and-drop
//
// Drop targets:
// - Placeholders exist to allow gaps but prevent deadspace when dragging within a container.
// - When dragging over a Tile, the placeholder next to the closest edge is activated.
// - Placeholders expand when active; event handlers are disabled while the container is scrolling.
//
// [Container]
// - [Placeholder 0.5]
// - [Tile        1  ]
// - [Placeholder 1.5]
// - [Tile        2  ]
// - [Placeholder 2.5]
// - [Tile        3  ]
// - [Placeholder 3.5]
//
// Implementation Notes
// - `asChild` composition (see the composite-components skill) factors out composable aspects (e.g., Focus, Mosaic, etc.)

const MOSAIC_STACK_NAME = 'MosaicStack';

/** Whether any item carries `aria-selected`: a stack with a selection is a listbox of options, the roles that carry it. */
const useSelectable = <TData,>(
  items: readonly TData[] | undefined,
  getId: GetId<TData>,
  itemProps: ((id: string) => Focus.ItemBinding | undefined) | undefined,
) =>
  useMemo(
    () => !!itemProps && !!items?.some((item) => itemProps(getId(item))?.['aria-selected'] !== undefined),
    [items, getId, itemProps],
  );

type MosaicStackTileComponent<TData = any> = FC<MosaicTileProps<TData>>;

type MosaicStackProps<TData = any> = Util.ThemedClassName<
  {
    role?: string;
    orientation?: Axis;
    getId: GetId<TData>;
    /**
     * The React key of an item's tile, when a tile should outlive the item it shows (a slot that shows
     * whichever item is current keeps its DOM as the item changes). Defaults to `getId`.
     */
    getKey?: GetId<TData>;
    items?: readonly TData[];
    scrollIntoView?: boolean;
    /**
     * Keeps the dragged item's tile mounted rather than removing it, for a tile that holds state a drag must not lose
     * (a running session, a draft). The tile must take itself out of the flow with `data-[mosaic-tile-state=dragging]:*`,
     * since the stack reserves its slot with a placeholder.
     */
    keepDragged?: boolean;
    Tile: MosaicStackTileComponent<TData>;
  } & Pick<MosaicTileProps<TData>, 'draggable' | 'debug'>
>;

/**
 * Linear layout of Mosaic tiles.
 * NOTE: This is a low-level component and should be wrapped by a scrollable container.
 */
const MosaicStackInner = Util.composable<HTMLDivElement, MosaicStackProps>(
  (
    {
      orientation: orientationProp = 'vertical',
      getId,
      getKey = getId,
      items,
      scrollIntoView = true,
      keepDragged = false,
      Tile,
      draggable = true,
      debug,
      ...props
    },
    forwardedRef,
  ) => {
    const {
      id,
      orientation = orientationProp,
      dragging,
      currentId,
      itemProps,
      registerScrollTo,
      setActiveLocation,
    } = useMosaicContainerContext(MOSAIC_STACK_NAME);
    const selectable = useSelectable(items, getId, itemProps);
    const visibleItems = useVisibleItems({ id, items, dragging: dragging?.source.data, getId });
    invariant(orientation === 'vertical' || orientation === 'horizontal', `Invalid orientation: ${orientation}`);

    // Reserve the dragged item's slot the instant it leaves `visibleItems`. The source is removed a frame
    // before any placeholder becomes active (the pointer still sits over the source, so no `onDragEnter`
    // has fired), which collapses the stack by the item's height and flickers the following tiles upward.
    // Activating the source-slot placeholder (location `index + 0.5`) in a layout effect fills the gap in
    // the same commit, before paint.
    const draggingSource = dragging?.source.data;
    const sourceIndex = useMemo(() => {
      if (!items || !draggingSource || draggingSource.containerId !== id) {
        return -1;
      }
      return items.findIndex((item) => getId(item) === draggingSource.id);
    }, [items, draggingSource, id, getId]);
    useLayoutEffect(() => {
      if (sourceIndex >= 0) {
        setActiveLocation(sourceIndex + 0.5);
        // A drop on the container itself reaches no tile or placeholder, and those are what close the gap.
        return () => setActiveLocation(undefined);
      }
    }, [sourceIndex, setActiveLocation]);

    const rootRef = useRef<HTMLDivElement>(null);
    const scrollToId = useCallback(
      (targetId: string) => {
        if (!scrollIntoView) {
          return;
        }

        const el = rootRef.current?.querySelector<HTMLElement>(`[data-object-id="${CSS.escape(targetId)}"]`);
        el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      },
      [scrollIntoView],
    );

    useEffect(() => {
      registerScrollTo(scrollToId);
      return () => registerScrollTo(undefined);
    }, [registerScrollTo, scrollToId]);

    const composedRef = useComposedRefs(rootRef, forwardedRef);

    // A kept source takes no location, since drop locations count the list without it.
    let location = 0;
    return (
      <div
        {...Util.composableProps(props, {
          role: selectable ? 'listbox' : 'list',
          classNames: [
            'flex',
            orientation === 'horizontal' && 'h-full [&>*]:shrink-0',
            orientation === 'vertical' && 'flex-col',
          ],
        })}
        ref={composedRef}
      >
        {draggable && <InternalPlaceholder orientation={orientation} location={0.5} />}
        {(keepDragged ? (items ?? []) : visibleItems).map((item, index) => {
          const kept = keepDragged && index === sourceIndex;
          if (!kept) {
            location++;
          }

          return (
            <Fragment key={getKey(item)}>
              <Tile
                id={getId(item)}
                data={item}
                location={kept ? index + 1 : location}
                draggable={draggable}
                current={getId(item) === currentId}
                binding={itemProps?.(getId(item))}
                debug={debug}
              />
              {draggable && !kept && <InternalPlaceholder orientation={orientation} location={location + 0.5} />}
            </Fragment>
          );
        })}
      </div>
    );
  },
);

MosaicStackInner.displayName = MOSAIC_STACK_NAME;

const MosaicStack = MosaicStackInner as <TData = any>(
  props: MosaicStackProps<TData> & { ref?: Ref<HTMLDivElement> },
) => ReactElement;

//
// VirtualStack
//

const MOSAIC_VIRTUAL_STACK_NAME = 'MosaicVirtualStack';

type MosaicVirtualStackProps<TData = any> = MosaicStackProps<TData> &
  Pick<
    ReactVirtualizerOptions<HTMLElement, HTMLDivElement>,
    'estimateSize' | 'gap' | 'getScrollElement' | 'overscan' | 'onChange'
  > & {
    /** Enables paginated loading; see `useVirtualizerPagination`. Requires `draggable={false}`. */
    pagination?: VirtualizerPaginationController;
    /** Rows from either loaded edge at which the adjacent page is requested. @default 12. */
    paginationThreshold?: number;
    /** Pads the first and last item by `gap`; `false` when the scroll viewport already pads its content. @default true. */
    inset?: boolean;
    /**
     * Slides rows to their new place when the order changes rather than jumping (rows are keyed by item
     * id, so a reorder is a change of offset). Off under `prefers-reduced-motion`.
     */
    animateReorder?: boolean;
    /**
     * `end` is for a log read from its newest item: the stack opens scrolled to its end, follows items appended while
     * it is there, and sits at the end of a flex column viewport that it does not fill. @default 'start'.
     */
    anchor?: 'start' | 'end';
  };

/** How far (px) from its end an end-anchored stack may be scrolled and still follow appended items. */
const END_THRESHOLD = 32;

/** How long a reordered row takes to reach its new place. */
const REORDER_TRANSITION = 'transform 480ms cubic-bezier(0.2, 0.8, 0.2, 1)';

const MosaicVirtualStackInner = forwardRef<HTMLDivElement, MosaicVirtualStackProps>(
  (
    {
      orientation = 'vertical',
      getId,
      items,
      scrollIntoView = true,
      Tile,
      estimateSize,
      getScrollElement,
      overscan = 8,
      gap,
      pagination,
      paginationThreshold,
      inset = true,
      animateReorder = false,
      anchor = 'start',
      onChange,
      draggable = true,
      debug,
      ...props
    },
    forwardedRef,
  ) => {
    invariant(Tile);
    invariant(!pagination || !draggable, 'pagination requires draggable={false}');
    const reducedMotion = Util.useReducedMotion();
    const transition = animateReorder && !reducedMotion ? REORDER_TRANSITION : undefined;
    const { id, dragging, currentId, itemProps, registerScrollTo } =
      useMosaicContainerContext(MOSAIC_VIRTUAL_STACK_NAME);
    const selectable = useSelectable(items, getId, itemProps);
    const visibleItems = useVisibleItems({ id, items, dragging: dragging?.source.data, getId });
    // In draggable mode virtual indices alternate: even=placeholder, odd=tile.
    // Wrap estimateSize so placeholders get 0 (their actual negligible height) and
    // tile slots receive the caller's estimate at the correct tile index.
    // This keeps getTotalSize() stable as items are measured → no scrollbar drift.
    const wrappedEstimateSize = draggable
      ? (index: number) => (index % 2 === 0 ? 0 : estimateSize(Math.floor(index / 2)))
      : estimateSize;

    const { onChange: handlePaginationChange, leadingSpace } = useVirtualizerPagination({
      items: visibleItems,
      getId,
      pagination,
      threshold: paginationThreshold,
    });
    const wasScrollingRef = useRef(false);
    const handleChange = useCallback(
      (nextVirtualizer: Virtualizer<HTMLElement, HTMLDivElement>, sync: boolean) => {
        const settled = wasScrollingRef.current && !nextVirtualizer.isScrolling;
        wasScrollingRef.current = nextVirtualizer.isScrolling;
        if (settled) {
          remeasureMounted(nextVirtualizer, orientation);
        }

        handlePaginationChange(nextVirtualizer);
        onChange?.(nextVirtualizer, sync);
      },
      [handlePaginationChange, onChange, orientation],
    );

    const virtualizer = useVirtualizer({
      // NOTE: When draggable we double the number of items to allow for placeholders.
      count: draggable ? visibleItems.length * 2 + 1 : visibleItems.length,
      estimateSize: wrappedEstimateSize,
      gap,
      // Inset by `gap` (inter-item spacing) plus any pagination spacer; see `useVirtualizerPagination`.
      paddingStart: (inset ? (gap ?? 0) : 0) + leadingSpace,
      paddingEnd: inset ? gap : 0,
      // Key measurements by stable item ID so the size cache survives scrolling;
      // without this, measurements are indexed by position and are lost when items reorder.
      getItemKey: draggable
        ? (index) => (index % 2 === 0 ? `ph-${index}` : getId(visibleItems![Math.floor(index / 2)]))
        : (index) => getId(visibleItems![index]),
      getScrollElement,
      overscan,
      onChange: handleChange,
      anchorTo: anchor,
      followOnAppend: anchor === 'end',
      scrollEndThreshold: anchor === 'end' ? END_THRESHOLD : undefined,
      // Scrolling to the end happens in a layout effect, where React cannot flush.
      useFlushSync: anchor !== 'end',
    });

    // `followOnAppend` covers only items added once the scroll element exists, so the first ones are placed here.
    const openedAtEndRef = useRef(false);
    const hasItems = visibleItems.length > 0;
    const scrollElement = getScrollElement();
    useLayoutEffect(() => {
      if (anchor === 'end' && !openedAtEndRef.current && scrollElement && hasItems) {
        openedAtEndRef.current = true;
        virtualizer.scrollToEnd();
      }
    }, [anchor, scrollElement, hasItems, virtualizer]);

    // Register scroll-to-item via virtualizer index lookup.
    const scrollToId = useCallback(
      (targetId: string) => {
        const itemIndex = visibleItems.findIndex((item) => getId(item) === targetId);
        if (itemIndex >= 0) {
          if (!scrollIntoView) {
            return;
          }

          const virtualIndex = draggable ? itemIndex * 2 + 1 : itemIndex;
          // Align to the item's start, but back off by the inter-item `gap` so the tile lands one gap below
          // the viewport edge rather than flush against it (a plain `scrollToIndex({ align: 'start' })`
          // scrolls the preceding gap out of view). When `inset` is false the viewport pads its own content:
          // that padding lies outside the virtualizer's offsets, so it already holds the tile clear of the
          // edge, and backing off as well would scroll the tail of the preceding row into view.
          const leading = inset ? (gap ?? 0) : 0;
          const [offset] = virtualizer.getOffsetForIndex(virtualIndex, 'start') ?? [];
          if (offset != null) {
            virtualizer.scrollToOffset(Math.max(0, offset - leading), { behavior: 'smooth' });
          }
        }
      },
      [visibleItems, getId, draggable, virtualizer, scrollIntoView, gap, inset],
    );

    useEffect(() => {
      registerScrollTo(scrollToId);
      return () => registerScrollTo(undefined);
    }, [registerScrollTo, scrollToId]);

    const virtualItems = virtualizer.getVirtualItems();
    const getData = (index: number): { data?: any; location: number } => {
      if (draggable) {
        if (index % 2 === 0) {
          return { location: Math.floor(index / 2) + 0.5 };
        } else {
          return { data: visibleItems![Math.floor(index / 2)], location: Math.floor(index / 2) + 1 };
        }
      } else {
        return { data: visibleItems![index], location: index + 1 };
      }
    };

    return (
      <div
        {...Util.composableProps(props, {
          role: selectable ? 'listbox' : 'list',
          classNames: [
            // shrink-0 is required: this div sets an explicit height via inline style (getTotalSize).
            // Without it, a parent flex container (e.g. ScrollArea.Viewport) would shrink this div
            // to the viewport height, collapsing the scroll content and causing scrollbar drift.
            'flex shrink-0',
            orientation === 'horizontal' && 'h-full [&>*]:shrink-0',
            orientation === 'vertical' && 'flex-col',
            anchor === 'end' && (orientation === 'vertical' ? 'mt-auto' : 'ms-auto'),
          ],
        })}
        style={{
          position: 'relative',
          ...(orientation === 'vertical'
            ? {
                width: '100%',
                height: virtualizer.getTotalSize(),
              }
            : {
                width: virtualizer.getTotalSize(),
                height: '100%',
              }),
        }}
        ref={forwardedRef}
      >
        {virtualItems.map(({ key, index, start }) => {
          const { data, location } = getData(index);
          return (
            <div
              key={key}
              data-index={index}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                transition,
                ...(orientation === 'vertical'
                  ? {
                      width: '100%',
                      transform: `translateY(${start}px)`,
                    }
                  : {
                      height: '100%',
                      transform: `translateX(${start}px)`,
                    }),
              }}
              ref={virtualizer.measureElement}
            >
              {data ? (
                <Tile
                  id={getId(data)}
                  data={data}
                  location={location}
                  draggable={draggable}
                  current={getId(data) === currentId}
                  binding={itemProps?.(getId(data))}
                  debug={debug}
                />
              ) : (
                <InternalPlaceholder orientation={orientation} location={location} />
              )}
            </div>
          );
        })}
      </div>
    );
  },
);

MosaicVirtualStackInner.displayName = MOSAIC_VIRTUAL_STACK_NAME;

const MosaicVirtualStack = MosaicVirtualStackInner as <TData = any>(
  props: MosaicVirtualStackProps<TData> & { ref?: Ref<HTMLDivElement> },
) => ReactElement;

(MosaicVirtualStack as any)[Symbol.for('dxos.composable')] = true;

/**
 * Re-measures every mounted item from the DOM.
 * During a smooth scroll virtual-core discards ResizeObserver measurements of items outside a window
 * around the scroll target and never replays them, so a tile that mounted or resized mid-scroll keeps
 * its estimated size (overlapping or gapping its neighbours) until it next changes size.
 */
const remeasureMounted = (virtualizer: Virtualizer<HTMLElement, HTMLDivElement>, orientation: Axis) => {
  virtualizer.elementsCache.forEach((element) => {
    if (element.isConnected) {
      const rect = element.getBoundingClientRect();
      virtualizer.resizeItem(
        virtualizer.indexFromElement(element),
        Math.round(orientation === 'horizontal' ? rect.width : rect.height),
      );
    }
  });
};

//
// InternalPlaceholder
//

const InternalPlaceholder = (props: MosaicPlaceholderProps<number>) => {
  return (
    <MosaicPlaceholder {...props} classNames={styles.placeholder.root}>
      <div
        className={mx(
          'flex h-full bg-base-surface border border-dashed border-separator rounded-xs',
          styles.placeholder.content,
        )}
      />
    </MosaicPlaceholder>
  );
};

InternalPlaceholder.displayName = 'InternalPlaceholder';

//
// Exports
//

export { MosaicStack, MosaicVirtualStack };

export type { MosaicStackProps, MosaicStackTileComponent, MosaicVirtualStackProps };
