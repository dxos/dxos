//
// Copyright 2026 DXOS.org
//

import { type RefObject, useEffect, useState } from 'react';

const OPEN_DELAY = 250;

/** A cell, or a name that is cut off, which has no column. */
type Target = { row: number; column?: number; rect: DOMRect };

/** The row and column a grid event happened on. */
export const cellAt = (target: EventTarget | null): { row?: number; column?: number; element?: Element } => {
  if (!(target instanceof Element)) {
    return {};
  }
  const element = target.closest('[data-column]') ?? undefined;
  const row = target.closest('[data-index]')?.getAttribute('data-index');
  const column = element?.getAttribute('data-column');
  return {
    ...(row ? { row: Number(row) } : {}),
    ...(column ? { column: Number(column) } : {}),
    ...(element ? { element } : {}),
  };
};

/** The cell the pointer rests on; one set of listeners for the whole grid. */
export const useHoveredCell = (viewportRef: RefObject<HTMLElement | null>): Target | undefined => {
  const [target, setTarget] = useState<Target>();

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over: Element | undefined;
    const close = () => {
      clearTimeout(timer);
      over = undefined;
      setTarget(undefined);
    };
    const handleOver = (event: PointerEvent) => {
      const { row, column, element: cell } = cellAt(event.target);
      const name = event.target instanceof Element ? event.target.closest('[data-name]') : null;
      const element = cell ?? (name && name.scrollWidth > name.clientWidth ? name : undefined);
      if (element && element === over) {
        return;
      }
      close();
      if (row === undefined || !element) {
        return;
      }
      over = element;
      timer = setTimeout(() => setTarget({ row, column, rect: element.getBoundingClientRect() }), OPEN_DELAY);
    };
    viewport.addEventListener('pointerover', handleOver);
    viewport.addEventListener('pointerleave', close);
    viewport.addEventListener('pointerdown', close);
    viewport.addEventListener('scroll', close, { passive: true });
    return () => {
      clearTimeout(timer);
      viewport.removeEventListener('pointerover', handleOver);
      viewport.removeEventListener('pointerleave', close);
      viewport.removeEventListener('pointerdown', close);
      viewport.removeEventListener('scroll', close);
    };
  }, [viewportRef]);

  return target;
};
