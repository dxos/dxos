//
// Copyright 2025 DXOS.org
//

import { ark } from '@ark-ui/react/factory';
import {
  type Edge,
  attachClosestEdge,
  extractClosestEdge,
} from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  type ElementDragPayload,
  draggable,
  dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview';
import { preserveOffsetOnSource } from '@atlaskit/pragmatic-drag-and-drop/element/preserve-offset-on-source';
import { setCustomNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview';
import { type DropTargetRecord } from '@atlaskit/pragmatic-drag-and-drop/types';
import React, {
  type PropsWithChildren,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { composeRefs } from '@dxos/react-hooks';
import {
  type DndLocation,
  type DndTileData,
  type Size,
  getSourceData,
  resizeAttributes,
  sizeStyle,
} from '@dxos/react-ui-dnd';
import * as Focus from '@dxos/react-ui/Focus';
import * as Util from '@dxos/react-ui/Util';

import { useMosaicContainerContext } from './MosaicContainerContext.ts';
import { MOSAIC_TILE_NAME, MosaicTileContextProvider, type MosaicTileState } from './MosaicTileContext.ts';

//
// Tile
//

// State attribute: data-[mosaic-tile-state=dragging]
const MOSAIC_TILE_STATE_ATTR = 'mosaic-tile-state';

type MosaicTileProps<TData = any, TLocation = DndLocation> = Util.ThemedClassName<
  PropsWithChildren<{
    className?: string;
    dragHandle?: HTMLElement | null;
    allowedEdges?: Edge[];
    id: string;
    data: TData;
    location: TLocation;
    draggable?: boolean;
    /**
     * Whether the browser's drag image follows the pointer. Turn it off for a tile that draws its own drag state from
     * `data-[mosaic-tile-state=dragging]`, such as one that stays on an axis, which a native drag image cannot.
     */
    nativeDragPreview?: boolean;
    /**
     * Gives way to a drag moving forward as soon as the pointer enters this tile, rather than at its midpoint. For a tile
     * dragged by a handle at its leading edge, which would otherwise travel a tile and a half to swap with its neighbor.
     */
    reorderOnEnter?: boolean;
    /** Whether this tile is the current (aria-current) item. */
    current?: boolean;
    /** Whether this tile is selected (aria-selected). */
    selected?: boolean;
    /** The tile's selection and activation from its container's `itemProps` (`Focus.ItemBinding`). */
    binding?: Focus.ItemBinding;
    /**
     * Initial extent in rem (width when the container is horizontal, height when vertical).
     * Pair with a child `Mosaic.ResizeHandle` to make the tile user-resizable; the consumer
     * persists committed sizes via {@link MosaicTileProps.onSizeChange}.
     */
    size?: Size;
    /** Called when the user commits a resize (on drop). */
    onSizeChange?: (size: Size) => void;
    /** Lower bound for the resizable extent in rem; enforced during drag and as a CSS min constraint. */
    minSize?: number;
    /** Upper bound for the resizable extent in rem; enforced during drag and as a CSS max constraint. */
    maxSize?: number;
    debug?: boolean;
  }>
>;

const MosaicTile = Util.slottable<HTMLDivElement, MosaicTileProps>(
  (
    {
      children,
      asChild,
      dragHandle: dragHandleProp,
      allowedEdges: allowedEdgesProp,
      location,
      id,
      data: dataProp,
      draggable: draggableProp,
      nativeDragPreview = true,
      reorderOnEnter = false,
      current,
      selected: selectedProp,
      binding,
      size: sizeProp,
      onSizeChange,
      minSize,
      maxSize,
      debug: _,
      ...props
    },
    forwardedRef,
  ) => {
    const rootRef = useRef<HTMLDivElement>(null);
    const composedRef = composeRefs<HTMLDivElement>(rootRef, forwardedRef);
    const { 'aria-selected': boundSelected, ...bindingHandlers } = binding ? Focus.bindItem(binding) : {};
    const selected = selectedProp ?? boundSelected;

    // State.
    const {
      id: containerId,
      eventHandler,
      orientation,
      scrolling,
      activeLocation,
      setActiveLocation,
    } = useMosaicContainerContext(MOSAIC_TILE_NAME);
    const [state, setState] = useState<MosaicTileState>({ type: 'idle' });

    // A ref since the drop target below would otherwise re-register each time the gap moves.
    const activeLocationRef = useRef(activeLocation);
    activeLocationRef.current = activeLocation;

    // A child `Mosaic.DragHandle` registers its element here; an explicit `dragHandle` prop wins.
    const [registeredDragHandle, setRegisteredDragHandle] = useState<HTMLElement | null>(null);
    const dragHandle = dragHandleProp ?? registeredDragHandle;

    // Live extent during a resize drag. Seeded from the prop; the consumer persists committed
    // sizes via `onSizeChange` and feeds the result back as `size` on the next render.
    const [size, setInternalSize] = useState<Size | undefined>(sizeProp);
    const setSize = useCallback(
      (nextSize: Size, commit?: boolean) => {
        setInternalSize(nextSize);
        if (commit) {
          onSizeChange?.(nextSize);
        }
      },
      [onSizeChange],
    );
    // The `size` prop is the source of truth; internal state exists only to reflect the live extent
    // during a drag (which commits back through `onSizeChange`). Re-sync when the prop changes so a
    // tile that first rendered without a size — e.g. before the breakpoint settled, or a
    // mobile/fullbleed → sliding branch switch that swaps `size` in — applies it once it arrives,
    // instead of staying stuck at its initial (often `undefined`) extent. A live drag never changes
    // the prop (only the committed drop does), so this does not fight the drag.
    useEffect(() => {
      setInternalSize(sizeProp);
    }, [sizeProp]);

    const allowedEdges = useMemo<Edge[]>(
      () => allowedEdgesProp || (orientation === 'vertical' ? ['top', 'bottom'] : ['left', 'right']),
      [allowedEdgesProp, orientation],
    );

    const data = useMemo<DndTileData>(
      () =>
        ({
          type: 'tile',
          id,
          containerId,
          data: dataProp,
          location,
        }) satisfies DndTileData,
      [containerId, location, dataProp],
    );

    // Apart from the drop target below, since scrolling suspends only that: a source unregistered by an autoscroll
    // mid-drag never hears the drop, and a tile kept mounted (see `keepDragged`) would stay hidden.
    useLayoutEffect(() => {
      const root = rootRef.current;
      if (!draggableProp || !root || !containerId) {
        return;
      }

      // Mark the drag as a move at the native level. pragmatic-drag-and-drop only sets `dropEffect` (on
      // dragover via `getDropEffect`), never `effectAllowed`, so the first dragstart frame shows the
      // browser's default green "+" copy cursor until the first drop target is entered.
      const handleNativeDragStart = (event: DragEvent) => {
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
        }
      };
      root.addEventListener('dragstart', handleNativeDragStart);

      return combine(
        () => root.removeEventListener('dragstart', handleNativeDragStart),
        draggable({
          element: root,
          dragHandle: dragHandle && state.type !== 'preview' ? dragHandle : undefined,
          canDrag: () => true,
          getInitialData: () => data,
          onGenerateDragPreview: ({ location, nativeSetDragImage }) => {
            if (!nativeDragPreview) {
              data.bounds = root.getBoundingClientRect();
              disableNativeDragPreview({ nativeSetDragImage });
              return;
            }

            setCustomNativeDragPreview({
              nativeSetDragImage,
              getOffset: preserveOffsetOnSource({
                element: root,
                input: location.current.input,
              }),
              render: ({ container }) => {
                data.bounds = root.getBoundingClientRect();
                setState({
                  type: 'preview',
                  container,
                  rect: root.getBoundingClientRect(),
                });
                return () => setState({ type: 'dragging' });
              },
            });
          },

          onDragStart: () => {
            setState({ type: 'dragging' });
          },
          onDrop: () => {
            setState({ type: 'idle' });
          },
        }),
      );
    }, [rootRef, forwardedRef, containerId, draggableProp, dragHandle, data, nativeDragPreview]);

    useLayoutEffect(() => {
      const root = rootRef.current;
      if (!draggableProp || !root || !containerId || scrolling) {
        return;
      }

      const handleChange = ({ self, source }: { self: DropTargetRecord; source: ElementDragPayload }) => {
        if (source.data.id !== dataProp.id) {
          const gap = activeLocationRef.current;
          const closestEdge: Edge | null =
            reorderOnEnter && typeof gap === 'number' && data.location > gap
              ? orientation === 'vertical'
                ? 'bottom'
                : 'right'
              : extractClosestEdge(self.data);
          const location = data.location + (closestEdge === 'top' || closestEdge === 'left' ? -0.5 : 0.5);
          setActiveLocation(location);
          setState({ type: 'target', closestEdge });
        }
      };

      return dropTargetForElements({
        element: root,
        getData: ({ input, element }) => attachClosestEdge(data, { input, element, allowedEdges }),
        canDrop: ({ source }) => {
          const data = getSourceData(source);
          // A tile kept mounted during its own drag (see `keepDragged`) must not react to the pointer leaving it.
          return (data && data.id !== id && eventHandler.canDrop?.({ source: data })) || false;
        },
        // Reorder is a move, not a copy — otherwise the browser shows the green "+" copy cursor.
        getDropEffect: () => 'move',
        onDragEnter: ({ self, source }) => {
          handleChange({ self, source });
        },
        onDragLeave: () => {
          setState({ type: 'idle' });
          setActiveLocation(undefined);
        },
        onDrag: ({ self, source }) => {
          handleChange({ self, source });
        },
        onDrop: () => {
          setState({ type: 'idle' });
          setActiveLocation(undefined);
        },
      });
    }, [
      rootRef,
      forwardedRef,
      containerId,
      draggableProp,
      eventHandler,
      data,
      scrolling,
      allowedEdges,
      orientation,
      reorderOnEnter,
      setActiveLocation,
    ]);

    // Unregistering skips the drag's `onDrop` and `onDragLeave`, so a tile made undraggable mid-drag resets itself.
    const stateRef = useRef(state);
    stateRef.current = state;
    useEffect(() => {
      if (draggableProp) {
        return;
      }
      if (stateRef.current.type === 'target') {
        const gap = activeLocationRef.current;
        if (typeof gap === 'number' && Math.abs(gap - data.location) === 0.5) {
          setActiveLocation(undefined);
        }
      }
      setState((state) => (state.type === 'idle' ? state : { type: 'idle' }));
    }, [draggableProp]);

    const { className, ...rest } = Util.composableProps(props, { classNames: 'relative outline-none' });

    // Apply the resize subject marker + explicit extent/bounds only when sized or bounded, so plain
    // tiles keep their intrinsic layout. The axis follows the container orientation (width vs height).
    const vertical = orientation === 'vertical';
    const sized = size != null;
    const bounded = sized || minSize != null || maxSize != null;
    const sizeStyles = {
      ...(sized && sizeStyle(size, vertical ? 'vertical' : 'horizontal')),
      ...(minSize != null && { [vertical ? 'minBlockSize' : 'minInlineSize']: `${minSize}rem` }),
      ...(maxSize != null && { [vertical ? 'maxBlockSize' : 'maxInlineSize']: `${maxSize}rem` }),
    };

    // NOTE: Ensure no gaps between cells (prevent drop indicators flickering).
    // NOTE: Ensure padding doesn't change position of cursor when dragging (no margins).
    return (
      <MosaicTileContextProvider
        state={state}
        setDragHandle={setRegisteredDragHandle}
        size={size}
        setSize={setSize}
        minSize={minSize}
        maxSize={maxSize}
      >
        <ark.div
          asChild={asChild}
          {...rest}
          {...bindingHandlers}
          {...(bounded && resizeAttributes)}
          {...(bounded && { style: { ...rest.style, ...sizeStyles } })}
          {...{
            'data-object-id': id,
            [`data-${MOSAIC_TILE_STATE_ATTR}`]: state.type,
          }}
          // A tile in a selection is an option, the role that carries `aria-selected`; the `current` / `selected` props
          // pair with `aria-current` / `aria-selected` so the `dx-current` / `dx-selected` / `dx-hover` utilities fire.
          role={selected === undefined ? 'listitem' : 'option'}
          aria-current={current ? 'true' : undefined}
          aria-selected={selected}
          className={className}
          ref={composedRef}
        >
          {children}
        </ark.div>

        {/* Dragging preview. Cloned at the source size; the live tile is removed from the list while
            dragging, so this clone is what the user sees following the cursor. NOTE: external SVG sprite
            `<use>` icons do not rasterize here — use inline SVG (see Mosaic.DragHandle) for drag affordances. */}
        {state.type === 'preview' &&
          createPortal(
            <ark.div
              asChild={asChild}
              {...{
                // NOTE: Use to control appearance while dragging.
                [`data-${MOSAIC_TILE_STATE_ATTR}`]: state.type,
              }}
              className={className}
              style={{
                width: `${state.rect.width}px`,
                height: `${state.rect.height}px`,
              }}
            >
              {children}
            </ark.div>,
            state.container,
          )}
      </MosaicTileContextProvider>
    );
  },
);

MosaicTile.displayName = MOSAIC_TILE_NAME;

export { MosaicTile };

export type { MosaicTileProps };
