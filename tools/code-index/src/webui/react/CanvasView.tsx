//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, type RefObject, useLayoutEffect, useMemo, useState } from 'react';

import { GridComponent } from '@dxos/react-ui-canvas';

import type * as Protocol from '../../workspace/Protocol.ts';
import { layoutCanvas } from '../canvasLayout.ts';

type Path = { readonly key: string; readonly d: string };

/** The connector from one card's right edge to another's left, as a curve, in the canvas's own coordinates. */
const connector = (from: DOMRect, to: DOMRect, origin: DOMRect, scroll: { left: number; top: number }): string => {
  const x1 = from.right - origin.left + scroll.left;
  const y1 = from.top - origin.top + scroll.top + Math.min(24, from.height / 2);
  const x2 = to.left - origin.left + scroll.left;
  const y2 = to.top - origin.top + scroll.top + Math.min(24, to.height / 2);
  const bend = Math.max(24, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
};

/**
 * The cards as a canvas: one column per step of opening (a card opened from another sits to its right),
 * with a connector from each card to the one it was opened from. It scrolls both ways.
 */
export const CanvasView = ({
  cards,
  parents,
  containerRef,
  renderCard,
}: {
  cards: readonly Protocol.TreeNode[];
  parents: ReadonlyMap<string, string>;
  containerRef: RefObject<HTMLDivElement | null>;
  renderCard: (node: Protocol.TreeNode) => ReactNode;
}) => {
  const byId = useMemo(() => new Map(cards.map((node) => [node.id, node])), [cards]);
  const layout = useMemo(
    () =>
      layoutCanvas(
        cards.map((node) => node.id),
        parents,
      ),
    [cards, parents],
  );
  const [paths, setPaths] = useState<readonly Path[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // The grid is drawn in screen space, so it is shifted by the scroll to stay fixed to the cards.
  const [scroll, setScroll] = useState({ x: 0, y: 0 });

  // Cards load their code after they mount, so the connectors are measured again whenever any card resizes.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const measure = () => {
      const origin = container.getBoundingClientRect();
      const scroll = { left: container.scrollLeft, top: container.scrollTop };
      const rectOf = (id: string) =>
        container.querySelector(`[data-canvas-card="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      setSize({ width: container.scrollWidth, height: container.scrollHeight });
      setPaths(
        layout.edges.flatMap(({ from, to }) => {
          const [start, end] = [rectOf(from), rectOf(to)];
          return start && end ? [{ key: `${from}→${to}`, d: connector(start, end, origin, scroll) }] : [];
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const card of container.querySelectorAll('[data-canvas-card]')) {
      observer.observe(card);
    }
    return () => observer.disconnect();
  }, [layout, containerRef]);

  return (
    <div className='relative dx-grow overflow-hidden'>
      <GridComponent variant='dots' showAxes={false} offset={{ x: -scroll.x, y: -scroll.y }} />
      <div
        ref={containerRef}
        className='absolute inset-0 overflow-auto'
        data-testid='tree-canvas'
        onScroll={(event) => setScroll({ x: event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop })}
      >
        <svg
          className='pointer-events-none absolute top-0 left-0 text-fg-muted'
          width={size.width}
          height={size.height}
          aria-hidden
        >
          {paths.map((path) => (
            <path
              key={path.key}
              d={path.d}
              fill='none'
              stroke='currentColor'
              strokeWidth={1.5}
              data-testid='tree-canvas-edge'
            />
          ))}
        </svg>
        <div className='relative flex w-max items-start gap-16 p-4'>
          {layout.columns.map((column, index) => (
            <div key={index} className='flex w-[480px] shrink-0 flex-col gap-6'>
              {column.map((id) => {
                const node = byId.get(id);
                return node ? (
                  <div
                    key={id}
                    className='bg-base-surface border-separator max-h-[480px] overflow-auto rounded-md border shadow-sm'
                    data-canvas-card={id}
                  >
                    {renderCard(node)}
                  </div>
                ) : null;
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
