//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { MAJOR_GRID_RATIO, type Point } from '@dxos/scene';

import { DETENT_PX, detentOf } from '../../utils/index.ts';

/**
 * Grid levels a fourfold apart, from a quarter of the minor grid to far past the major one, so the levels
 * on screen depend on the zoom alone: a child scene seen at a quarter scale draws the same lines as its
 * parent, and a far zoom-out still shows a grid.
 */
export const GRID_LEVELS = [1 / MAJOR_GRID_RATIO, 1, MAJOR_GRID_RATIO, MAJOR_GRID_RATIO ** 2, MAJOR_GRID_RATIO ** 3];

/** Screen px a cell must cover to be drawn, and the most lines a level may draw before it is dropped. */
export const GRID_RANGE: [number, number] = [6, 2048];

export type SceneSnap = {
  /** The finest level drawn, in scene units; everything a gesture places lands on it. */
  minor: number;
  /** `MAJOR_GRID_RATIO` of those: the lines the grid draws heavier, and a type's fallback minimum size. */
  major: number;
  /** Rounds to {@link minor}: the smallest cell on screen is the smallest step a gesture can take. */
  snap: (value: number) => number;
  /** A press that has moved less than half a minor cell with snap on: a click, which moves and resizes nothing. */
  isClick: (offset: Point) => boolean;
  /** {@link DETENT_PX} in scene units at the zoom. */
  detent: number;
  /**
   * The offset a move applies: on each axis the pressed node's top-left (`anchor`) is held on the grid while within
   * the detent of a line, and follows the pointer otherwise.
   */
  moveDelta: (anchor: Point, offset: Point) => Point;
};

/**
 * What a gesture lands on: the finest grid level actually drawn, which is what the user is aiming at. A level
 * fixed in scene units parts company with the lines as soon as the zoom moves — `Grid` keeps a level only
 * while its cells are legible on screen, so far enough in the drawn lines are finer than the snap and far
 * enough out (a nested scene, entered at a fraction of the parent's zoom) they are coarser and the snap
 * stops landing on anything visible. Reading the level back from the same rule keeps the two the same by
 * construction.
 */
const minorLevel = (grid: number, zoom: number): number => {
  const levels = GRID_LEVELS.map((ratio) => ratio * grid);
  return levels.find((size) => size * zoom >= GRID_RANGE[0]) ?? levels[levels.length - 1];
};

export type SceneSnapOptions = {
  /** A move follows the pointer, held to nothing on the grid: something else places it (a lattice cell). */
  freeMove?: boolean;
};

const snapOn = (minor: number, enabled: boolean, detent: number, { freeMove }: SceneSnapOptions = {}): SceneSnap => {
  const major = minor * MAJOR_GRID_RATIO;
  // The finest level drawn, not the major one: a gesture lands on the smallest cell the user can see, so a shape can
  // be put beside another a cell away rather than four.
  const snap = (value: number) => (enabled ? Math.round(value / minor) * minor : value);
  // A node a cell off a line would otherwise jump to one on a click's jitter, so a press that has not left half a
  // minor cell does not move.
  const isClick = (offset: Point) => enabled && Math.hypot(offset.x, offset.y) < minor / 2;
  const hold = (value: number) => detentOf(value, snap(value), detent);
  const moveDelta = (anchor: Point, offset: Point): Point =>
    isClick(offset)
      ? { x: 0, y: 0 }
      : freeMove
        ? offset
        : { x: hold(anchor.x + offset.x) - anchor.x, y: hold(anchor.y + offset.y) - anchor.y };
  return { minor, major, detent, snap, isClick, moveDelta };
};

/** The snap for a view's grid, zoom and snap toggle. */
export const sceneSnap = (grid: number, zoom: number, enabled: boolean, options?: SceneSnapOptions): SceneSnap =>
  snapOn(minorLevel(grid, zoom), enabled, DETENT_PX / zoom, options);

/** `sceneSnap`, stable while the zoom, the drawn level, the toggle and the options hold. */
export const useSceneSnap = (grid: number, zoom: number, enabled: boolean, options?: SceneSnapOptions): SceneSnap => {
  const minor = minorLevel(grid, zoom);
  const freeMove = options?.freeMove;
  return useMemo(() => snapOn(minor, enabled, DETENT_PX / zoom, { freeMove }), [minor, enabled, zoom, freeMove]);
};
