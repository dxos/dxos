//
// Copyright 2026 DXOS.org
//

/** The gap between the editor and the toolbar, and the least between the toolbar and the window's edge, in px. */
export const FLOATING_GUTTER = 4;

export type FloatingSide = 'top' | 'bottom';

type Extent = { top: number; bottom: number };

export type FloatingTopProps = {
  /** The side of the editor the toolbar is to stand at. */
  side: FloatingSide;
  /** The editor, in the window. */
  anchor: Extent;
  /** The toolbar's height. */
  height: number;
  /** The window's height. */
  viewport: number;
  /** The room the toolbar is kept to, in the window; the window where there is none. */
  bounds?: Extent;
};

/**
 * Where a floating toolbar's top edge goes: beside the editor on `side`, or on the other side where `side` has no
 * room. It stays inside `bounds` where they have the room for it, over the editor if no side has, and inside the
 * window in any case.
 */
export const floatingTop = ({ side, anchor, height, viewport, bounds }: FloatingTopProps): number => {
  const floor = viewport - height - FLOATING_GUTTER;
  const above = anchor.top - height - FLOATING_GUTTER;
  const below = anchor.bottom + FLOATING_GUTTER;
  const highest = Math.max(FLOATING_GUTTER, bounds?.top ?? 0);
  const lowest = Math.min(floor, bounds ? bounds.bottom - height : floor);
  const fits = side === 'top' ? above >= highest : below <= lowest;
  const chosen = (side === 'top') === fits ? above : below;
  const bounded = lowest >= highest ? Math.max(highest, Math.min(chosen, lowest)) : chosen;
  return Math.max(FLOATING_GUTTER, Math.min(bounded, floor));
};
