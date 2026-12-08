//
// Copyright 2026 DXOS.org
//

import React, {
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { GridComponent } from '@dxos/react-ui-canvas';
import * as Button from '@dxos/react-ui/Button';
import { mx } from '@dxos/ui-theme';

import type * as Protocol from '../../workspace/Protocol.ts';
import { type Camera, fit, initialCamera, pan, reveal, zoomAt } from '../canvasCamera.ts';
import { layoutCanvas } from '../canvasLayout.ts';

type Path = { readonly key: string; readonly d: string };

/** A rect in the content's own (unzoomed) coordinates, from its on-screen rect. */
const toContent = (rect: DOMRect, origin: DOMRect, scale: number) => ({
  x: (rect.left - origin.left) / scale,
  y: (rect.top - origin.top) / scale,
  width: rect.width / scale,
  height: rect.height / scale,
});

/** The connector from one card's right edge to another's left, as a curve, in content coordinates. */
const connector = (from: ReturnType<typeof toContent>, to: ReturnType<typeof toContent>): string => {
  const x1 = from.x + from.width;
  const y1 = from.y + Math.min(24, from.height / 2);
  const x2 = to.x;
  const y2 = to.y + Math.min(24, to.height / 2);
  const bend = Math.max(24, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
};

/** Whether a wheel over `target` belongs to a card that can still scroll that way, rather than to the canvas. */
const cardScrolls = (target: EventTarget | null, dx: number, dy: number): boolean => {
  const card = target instanceof Element ? target.closest('[data-canvas-card]') : null;
  if (!(card instanceof HTMLElement)) {
    return false;
  }
  const vertical =
    dy !== 0 && (dy > 0 ? card.scrollTop + card.clientHeight < card.scrollHeight - 1 : card.scrollTop > 0);
  const horizontal =
    dx !== 0 && (dx > 0 ? card.scrollLeft + card.clientWidth < card.scrollWidth - 1 : card.scrollLeft > 0);
  return vertical || horizontal;
};

/** Ctrl+wheel is what a trackpad pinch arrives as; one notch of a mouse wheel is ~100 delta. */
const zoomFactor = (deltaY: number) => Math.exp(-deltaY / 300);

/**
 * The cards as a canvas: one column per step of opening (a card opened from another sits to its right),
 * with a connector from each card to the one it was opened from. A camera pans and zooms over it:
 * pinch or ctrl+wheel zooms about the cursor, the wheel or a drag on the background pans, and a card
 * revealed out of view zooms the canvas out to fit. A card dragged by its header stays where it is put.
 */
export const CanvasView = ({
  cards,
  parents,
  containerRef,
  revealed,
  renderCard,
}: {
  cards: readonly Protocol.TreeNode[];
  parents: ReadonlyMap<string, string>;
  containerRef: RefObject<HTMLDivElement | null>;
  /** The card last opened or asked for; a new count reveals it again. */
  revealed?: { readonly id: string; readonly count: number };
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
  const contentRef = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState<Camera>(initialCamera);
  // Read by the measuring effect, which must not re-run (and re-measure) on every pan.
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  // How far each card has been dragged from where the layout puts it, in content coordinates.
  const [moved, setMoved] = useState<ReadonlyMap<string, { x: number; y: number }>>(new Map());
  const [lifted, setLifted] = useState<string>();
  const [paths, setPaths] = useState<readonly Path[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Cards load their code after they mount, so the connectors are measured again whenever any card resizes.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) {
      return;
    }
    const measure = () => {
      const origin = content.getBoundingClientRect();
      const scale = cameraRef.current.scale;
      const rectOf = (id: string) => {
        const rect = content.querySelector(`[data-canvas-card="${CSS.escape(id)}"]`)?.getBoundingClientRect();
        return rect && toContent(rect, origin, scale);
      };
      setSize({ width: content.offsetWidth, height: content.offsetHeight });
      setPaths(
        layout.edges.flatMap(({ from, to }) => {
          const [start, end] = [rectOf(from), rectOf(to)];
          return start && end ? [{ key: `${from}→${to}`, d: connector(start, end) }] : [];
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const card of content.querySelectorAll('[data-canvas-card]')) {
      observer.observe(card);
    }
    return () => observer.disconnect();
  }, [layout, moved]);

  // A card opened out of view zooms the canvas out to fit, then pans to it; once its code has loaded too.
  useEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    const card = revealed && content?.querySelector<HTMLElement>(`[data-canvas-card="${CSS.escape(revealed.id)}"]`);
    if (!container || !content || !card) {
      return;
    }
    const show = () => {
      const scale = cameraRef.current.scale;
      const rect = toContent(card.getBoundingClientRect(), content.getBoundingClientRect(), scale);
      const viewport = { width: container.clientWidth, height: container.clientHeight };
      const contentSize = { width: content.offsetWidth, height: content.offsetHeight };
      setCamera((current) => reveal(current, rect, contentSize, viewport));
    };
    show();
    const observer = new ResizeObserver(show);
    observer.observe(card);
    // Only while the card settles: after that the reader's own panning must not be undone.
    const timer = setTimeout(() => observer.disconnect(), 1500);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [revealed, containerRef]);

  // React's wheel listener is passive, and a pinch must not also zoom the whole page.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const bounds = container.getBoundingClientRect();
        const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        setCamera((current) => zoomAt(current, point, zoomFactor(event.deltaY)));
      } else if (!cardScrolls(event.target, event.deltaX, event.deltaY)) {
        event.preventDefault();
        setCamera((current) => pan(current, -event.deltaX, -event.deltaY));
      }
    };
    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [containerRef]);

  // A drag on the background pans; a drag on a card's header moves that card.
  const drag = useRef<{ x: number; y: number; card?: string } | undefined>(undefined);
  const handlePointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest('[data-canvas-card]');
    const grip = card && target?.closest('[data-canvas-grip]') && !target?.closest('button, a, select, input');
    if (event.button !== 0 || (card && !grip)) {
      return;
    }
    const id = grip ? (card.getAttribute('data-canvas-card') ?? undefined) : undefined;
    // A drag that moves something must not also select the text it passes over.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, card: id };
    if (id !== undefined) {
      setLifted(id);
    }
  }, []);
  const handlePointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from) {
      return;
    }
    drag.current = { ...from, x: event.clientX, y: event.clientY };
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    const id = from.card;
    if (id === undefined) {
      setCamera((current) => pan(current, dx, dy));
      return;
    }
    const scale = cameraRef.current.scale;
    setMoved((current) => {
      const offset = current.get(id) ?? { x: 0, y: 0 };
      return new Map(current).set(id, { x: offset.x + dx / scale, y: offset.y + dy / scale });
    });
  }, []);
  const handlePointerUp = useCallback(() => {
    drag.current = undefined;
  }, []);

  const zoomBy = useCallback(
    (factor: number) => {
      const container = containerRef.current;
      const center = container ? { x: container.clientWidth / 2, y: container.clientHeight / 2 } : { x: 0, y: 0 };
      setCamera((current) => zoomAt(current, center, factor));
    },
    [containerRef],
  );
  const handleFit = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (container && content) {
      setCamera(
        fit(
          { width: content.offsetWidth, height: content.offsetHeight },
          { width: container.clientWidth, height: container.clientHeight },
        ),
      );
    }
  }, [containerRef]);

  return (
    <div className='relative dx-grow overflow-hidden'>
      <GridComponent variant='dots' showAxes={false} scale={camera.scale} offset={{ x: camera.x, y: camera.y }} />
      <div
        ref={containerRef}
        className='dx-cover touch-none overflow-hidden'
        data-testid='tree-canvas'
        data-scale={camera.scale}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          ref={contentRef}
          className='absolute top-0 left-0 origin-top-left'
          style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}
        >
          <svg
            className='pointer-events-none absolute top-0 left-0 overflow-visible text-fg-muted'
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
          <div className='relative flex w-max items-start gap-16'>
            {layout.columns.map((column, index) => (
              <div key={index} className='flex w-[480px] shrink-0 flex-col gap-6'>
                {column.map((id) => {
                  const node = byId.get(id);
                  const offset = moved.get(id);
                  return node ? (
                    <div
                      key={id}
                      className={mx(
                        'bg-base-surface border-separator relative max-h-[480px] touch-auto overflow-auto rounded-md border shadow-sm',
                        '[&_[data-canvas-grip]]:cursor-grab [&_[data-canvas-grip]]:select-none',
                        lifted === id && 'z-10',
                      )}
                      style={offset && { transform: `translate(${offset.x}px, ${offset.y}px)` }}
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
      <div
        className='absolute right-2 bottom-2 flex gap-1 rounded-md bg-base-surface shadow-sm'
        data-testid='tree-canvas-zoom'
      >
        <Button.Root
          variant='ghost'
          icon='ph--minus--regular'
          iconOnly
          label='Zoom out'
          onClick={() => zoomBy(1 / 1.25)}
        />
        <Button.Root
          variant='ghost'
          icon='ph--frame-corners--regular'
          iconOnly
          label='Fit'
          onClick={handleFit}
          data-testid='tree-canvas-fit'
        />
        <Button.Root variant='ghost' icon='ph--plus--regular' iconOnly label='Zoom in' onClick={() => zoomBy(1.25)} />
      </div>
    </div>
  );
};
