//
// Copyright 2026 DXOS.org
//

import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { type ElementDragPayload, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { type DragLocation, type DragLocationHistory } from '@atlaskit/pragmatic-drag-and-drop/types';
import React, { type PropsWithChildren, useCallback, useEffect, useRef, useState } from 'react';

import { log } from '@dxos/log';

import { DndRootContextProvider } from './DndRootContext.ts';
import { forwardDragEnd } from './forward-drag-end.ts';
import { getRefusedLink } from './refused-link.ts';
import { isLinking, resolveDrop } from './resolve-drop.ts';
import { type DndContainerHandler, type DndData, type DndTileData } from './types.ts';

//
// Context
//

type DndDraggingSource = {
  data: DndTileData;
  handler?: DndContainerHandler;
  container?: Element;
};

type DndDraggingTarget = {
  data: DndData;
  handler?: DndContainerHandler;
};

export type DndDraggingState = {
  source: DndDraggingSource;
  target?: DndDraggingTarget;
  /** A drop would leave the item where it is, so its container keeps showing it. */
  link?: boolean;
};

// TODO(burdon): Check id matches.
const getSourceContainer = ({ initial }: DragLocationHistory): Element | undefined =>
  initial.dropTargets.find((target) => target.data.type === 'container')?.element;

//
// Root
//

const DND_ROOT_NAME = 'Dnd.Root';

type DndRootProps = PropsWithChildren;

/**
 * Headless: provides drag-and-drop orchestration and context only, renders no DOM of its own.
 * Consumers wrap the visible chrome they control (typically via `Dnd.Container`).
 */
const DndRoot = ({ children }: DndRootProps) => {
  const [handlers, setHandlers] = useState<Record<string, DndContainerHandler>>({});
  const [dragging, setDragging] = useState<DndDraggingState | undefined>();
  // A ref, since the monitor below registers again when a container mounts, also during a drag.
  const lastOverRef = useRef<DragLocation>(undefined);

  const getSourceHandler = useCallback(
    (source: ElementDragPayload): { data: DndTileData; handler?: DndContainerHandler } => {
      const data = source.data as DndTileData;
      return { data, handler: handlers[data.containerId] };
    },
    [handlers],
  );

  const getTargetHandler = useCallback(
    ({ current }: Pick<DragLocationHistory, 'current'>): { data?: DndData; handler?: DndContainerHandler } => {
      for (const target of current.dropTargets) {
        const data = target.data as DndData;
        let containerId: string;
        switch (data.type) {
          case 'tile':
          case 'placeholder':
            containerId = data.containerId;
            break;
          case 'container':
            containerId = data.id;
            break;
        }

        const handler = handlers[containerId];
        if (handler) {
          return { data, handler };
        }
      }

      return {};
    },
    [handlers],
  );

  useEffect(() => {
    const handleChange = ({ source, location }: { source: ElementDragPayload; location: DragLocationHistory }) => {
      const { data: sourceData } = getSourceHandler(source);
      const { data: targetData, handler } = getTargetHandler(location);
      setDragging((dragging) => {
        dragging?.target?.handler?.onCancel?.();
        return {
          source: {
            data: sourceData,
            handler: handlers[sourceData.containerId],
            container: getSourceContainer(location),
          },
          target: targetData && {
            data: targetData,
            handler,
          },
          link: isLinking(handlers[sourceData.containerId], handler, location.current.input),
        };
      });
    };

    const handleCancel = (location: DragLocationHistory) => {
      // From the location rather than the state, which a long hold over nothing has already cleared.
      const container = getSourceContainer(location);
      setDragging((dragging) => {
        requestAnimationFrame(() => {
          dragging?.target?.handler?.onCancel?.();
          container?.dispatchEvent(new CustomEvent('dnd:cancel', { bubbles: true }));
        });

        return undefined;
      });
    };

    let noTargetTimeout: NodeJS.Timeout;

    // Main controller.
    return combine(
      monitorForElements({
        // Only monitor Dnd tile drags; other pragmatic-dnd sources under this root are not ours to handle.
        canMonitor: ({ source }) => source.data.type === 'tile',
        /**
         * Dragging started within any container.
         */
        onDragStart: ({ source, location }) => {
          log('Root.onDragStart', {
            source: source.data,
            location: location.current.dropTargets.map((target) => target.data),
          });

          forwardDragEnd(source.element);
          lastOverRef.current = undefined;
          handleChange({ source, location });
        },

        /**
         * Dragging entered a new container.
         */
        onDropTargetChange: ({ source, location }) => {
          clearTimeout(noTargetTimeout);
          log('Root.onDropTargetChange', {
            source: source.data,
            location: location.current.dropTargets.map((target) => target.data),
          });

          // Stop dragging if there are no drop targets (or we are cancelling).
          if (location.current.dropTargets.length === 0) {
            noTargetTimeout = setTimeout(() => setDragging(undefined), 1_000);
          } else {
            lastOverRef.current = location.current;
            handleChange({ source, location });
          }
        },

        /**
         * Dragging within any container.
         */
        onDrag: ({ source, location }) => {
          if (location.current.dropTargets.length > 0) {
            lastOverRef.current = location.current;
          }
          const { data, handler: sourceHandler } = getSourceHandler(source);
          const { handler } = getTargetHandler(location);
          // The key can be pressed or released without a change of target.
          const link = isLinking(sourceHandler, handler, location.current.input);
          setDragging((dragging) => (dragging && dragging.link !== link ? { ...dragging, link } : dragging));
          if (handler) {
            const { clientX: x, clientY: y } = location.current.input;
            handler.onDrag?.({ source: data, position: { x, y } });
          }
        },

        /**
         * Dragging ended.
         */
        onDrop: ({ source, location }) => {
          // Left to run, it would end a drag started within a second of this one.
          clearTimeout(noTargetTimeout);
          log.info('Root.onDrop', {
            source: source.data,
            location: location.current.dropTargets.map((target) => target.data),
          });

          // Get the source container.
          const { data: sourceData, handler: sourceHandler } = getSourceHandler(source);
          // NOTE: When dragging is cancelled (e.g., user presses ESC) onDrop is only called after a subsequent event.
          // NOTE: pDND blocks ESC event propagation while dragging.
          // - ESC only flips internal state.
          // - Completion happens on the next processed input event.
          // - This avoids reentrancy and keeps pointer/keyboard behavior consistent.
          // - We set dragging to undefined in onDropTargetChange after a delay if there are no drop targets.
          try {
            if (!sourceHandler) {
              log.warn('invalid source', {
                source: sourceData,
                handlers: Object.keys(handlers),
              });
              return;
            }

            const refusedLink = sourceHandler.allowLink
              ? getRefusedLink(location.current, lastOverRef.current)
              : undefined;
            const current = refusedLink ?? location.current;
            if (current.dropTargets.length === 0) {
              log.info('cancelled');
            } else {
              // Get the target container.
              const { data: targetData, handler: targetHandler } = getTargetHandler({ current });
              if (!targetHandler) {
                log.warn('invalid target', {
                  source: sourceData,
                  location,
                  handlers: Object.keys(handlers),
                });
                return;
              }

              const link = isLinking(sourceHandler, targetHandler, current.input);
              // Only a link is completed for the browser, and only if the target, which it no longer asks, still accepts it.
              if (refusedLink && (!link || targetHandler.canDrop?.({ source: sourceData }) === false)) {
                log.info('cancelled');
                return;
              }

              // TODO(burdon): Check object doesn't already exist in the collection.
              resolveDrop(sourceHandler, targetHandler, sourceData, targetData, { link });
            }
          } finally {
            handleCancel(location);
          }
        },
      }),
    );
  }, [handlers, getSourceHandler, getTargetHandler]);

  return (
    <DndRootContextProvider
      containers={handlers}
      addContainer={(container) =>
        setHandlers((containers) => ({
          ...containers,
          [container.id]: container,
        }))
      }
      removeContainer={(id) =>
        setHandlers((containers) => {
          delete containers[id];
          return { ...containers };
        })
      }
      dragging={dragging}
    >
      {children}
    </DndRootContextProvider>
  );
};

DndRoot.displayName = DND_ROOT_NAME;

export const Dnd = { Root: DndRoot };
