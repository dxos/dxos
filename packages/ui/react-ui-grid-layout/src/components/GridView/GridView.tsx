//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
  type PropsWithChildren,
  createContext as createReactContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext } from '@dxos/react-hooks';
import { Util } from '@dxos/react-ui';
import { mx } from '@dxos/ui-theme';

import {
  type Grid,
  type GridCellAlign,
  type GridTrack,
  type LayoutRect,
  type Placement,
  type SizedGrid,
  gridLines,
} from '../../grid/index.ts';

type GridViewContextValue = {
  /** The grid and the size its lines are worked out at. */
  grid: SizedGrid;
  /** The lines of each axis in the pixels of that size. */
  cols: readonly number[];
  rows: readonly number[];
};

const [GridViewProvider, useGridView] = createContext<GridViewContextValue>('GridView');

/** The lines of each axis of a grid, in the pixels of its size. */
type GridViewLines = { cols: readonly number[]; rows: readonly number[] };

const percent = (value: number, total: number): string => `${(value / total) * 100}%`;

/** A box of a sized grid as a share of it, so it stands on the same lines at any size the grid is drawn at. */
const rectStyle = (
  grid: { width: number; height: number },
  { left, top, width, height }: LayoutRect,
): CSSProperties => ({
  left: percent(left, grid.width),
  top: percent(top, grid.height),
  width: percent(width, grid.width),
  height: percent(height, grid.height),
});

const isSized = (grid: Grid | SizedGrid): grid is SizedGrid => 'width' in grid && 'height' in grid;

/** Tracks as CSS sizes them: a share has a floor of zero, so what a cell holds cannot widen its track. */
const trackList = (tracks: readonly GridTrack[], rem: number | undefined): string | undefined =>
  tracks.length === 0
    ? undefined
    : tracks
        .map(({ unit, value }) => {
          switch (unit) {
            case 'fr':
              return `minmax(0,${value}fr)`;
            case 'auto':
              return 'auto';
            case 'px':
              return `${value}px`;
            case 'rem':
              return rem === undefined ? `${value}rem` : `${value * rem}px`;
          }
        })
        .join(' ');

/** The tracks between `lines` as shares of the whole, which no content and no drawn size can move. */
const shareList = (lines: readonly number[]): string => {
  const total = lines[lines.length - 1] || 1;
  return lines
    .slice(1)
    .map((line, index) => percent(line - lines[index], total))
    .join(' ');
};

//
// Debug
//

// A plain context with a default, since most grids are drawn under no `Debug` at all.
const GridViewDebugContext = createReactContext(false);

type GridViewDebugProps = PropsWithChildren<{
  /** Whether the lines are drawn; a story's control turns them off without taking the element away. */
  lines?: boolean;
}>;

/**
 * Draws the lines of every grid under it over what the grid holds, however deep it is drawn: for looking at a
 * layout, not for a reader. A grid with no size has no lines worked out, so its cells are outlined.
 */
const GridViewDebug = ({ children, lines = true }: GridViewDebugProps) => (
  <GridViewDebugContext.Provider value={lines}>{children}</GridViewDebugContext.Provider>
);

GridViewDebug.displayName = 'GridView.Debug';

/**
 * The lines of a sized grid, each at its share of the grid so they stand at any size it is drawn at. A slide is
 * drawn at its page's size and scaled to fit, down to a thumbnail, so a line's thickness is divided by that scale:
 * it is one pixel of the screen at any of them.
 */
const GridViewLinesOverlay = ({ cols, rows }: GridViewLines) => {
  const [width, height] = [cols[cols.length - 1] || 1, rows[rows.length - 1] || 1];
  const overlay = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const element = overlay.current;
    const view = element?.ownerDocument.defaultView;
    if (!element || !view) {
      return;
    }
    const measure = () => {
      const drawn = element.getBoundingClientRect().width;
      if (drawn > 0 && element.offsetWidth > 0) {
        setScale(drawn / element.offsetWidth);
      }
    };
    measure();
    // A scale is a transform, which no observer of an element's size sees; the window's size is what changes it.
    view.addEventListener('resize', measure);
    return () => view.removeEventListener('resize', measure);
  }, []);
  const line = `${1 / scale}px`;
  return (
    <div ref={overlay} aria-hidden data-testid='grid-view.lines' className='dx-cover z-10 pointer-events-none'>
      {cols.map((position, index) => (
        <div
          key={`col-${index}`}
          data-axis='cols'
          className='absolute inset-y-0 -translate-x-1/2 bg-fg-subtle'
          style={{ left: percent(position, width), width: line }}
        />
      ))}
      {rows.map((position, index) => (
        <div
          key={`row-${index}`}
          data-axis='rows'
          className='absolute inset-x-0 -translate-y-1/2 bg-fg-subtle'
          style={{ top: percent(position, height), height: line }}
        />
      ))}
    </div>
  );
};

//
// Root
//

type GridViewRootProps = PropsWithChildren<{
  /**
   * The tracks to lay down. A grid that states its size keeps that shape and is laid out from its sizes alone, never
   * from what it holds; one with no size takes the size it is given and sizes its tracks as CSS does. With no grid,
   * the element is a grid whose tracks its classes set.
   */
  grid?: Grid | SizedGrid;
  /** How many pixels a `rem` is for a grid with no size; the document's own where not said. */
  rem?: number;
  /**
   * The lines of a sized grid where they were measured from what is drawn, as they must be for a track as wide as
   * what it holds; worked out from the tracks where not given.
   */
  lines?: GridViewLines;
}>;

/**
 * The one element every grid is drawn as: a CSS grid whose tracks are the grid's. Whatever draws through it (an
 * editor, a view of what the grid lays out, written markup) draws the same boxes, and a grid in a cell is another
 * of these.
 */
const GridViewRoot = Util.composable<HTMLDivElement, GridViewRootProps>(
  ({ children, grid, rem, lines: measured, ...props }, forwardedRef) => {
    const debug = useContext(GridViewDebugContext);
    const sized = grid && isSized(grid) ? grid : undefined;
    const lines = useMemo(
      () => (sized ? (measured ?? { cols: gridLines(sized, 'cols'), rows: gridLines(sized, 'rows') }) : undefined),
      [sized, measured],
    );
    const { style, ...rest } = Util.composableProps<HTMLDivElement>(props, {
      classNames: sized
        ? 'relative min-w-0 min-h-0'
        : debug
          ? '[&>*]:outline-2 [&>*]:outline-dashed [&>*]:-outline-offset-1 [&>*]:outline-fg-subtle'
          : undefined,
    });
    const tracks: CSSProperties =
      sized && lines
        ? {
            gridTemplateColumns: shareList(lines.cols),
            gridTemplateRows: shareList(lines.rows),
            aspectRatio: `${sized.width} / ${sized.height}`,
          }
        : {
            gridTemplateColumns: grid && trackList(grid.cols, rem),
            gridTemplateRows: grid && trackList(grid.rows, rem),
          };
    const element = (
      <div {...rest} style={{ display: 'grid', ...tracks, ...style }} ref={forwardedRef}>
        {children}
        {debug && sized && lines && <GridViewLinesOverlay cols={lines.cols} rows={lines.rows} />}
      </div>
    );
    return sized && lines ? (
      <GridViewProvider grid={sized} cols={lines.cols} rows={lines.rows}>
        {element}
      </GridViewProvider>
    ) : (
      element
    );
  },
);

GridViewRoot.displayName = 'GridView.Root';

//
// Cell
//

const ALIGN: Record<GridCellAlign, string> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
};

const JUSTIFY: Record<GridCellAlign, string> = {
  start: 'items-start text-start',
  center: 'items-center text-center',
  end: 'items-end text-end',
};

type GridViewCellProps = PropsWithChildren<{
  /**
   * The tracks the cell covers: a cell of the grid, or the box around several that are filled as one. A cell with no
   * placement takes the next free track, as a child of written markup does.
   */
  placement?: Placement;
  /** Where content stands down the cell, and across it. */
  align?: GridCellAlign;
  justify?: GridCellAlign;
}>;

/** One box of a grid, over the tracks of `placement`, with its content set down and across it. */
const GridViewCell = Util.composable<HTMLDivElement, GridViewCellProps>(
  ({ children, placement, align, justify, ...props }, forwardedRef) => {
    const { style, ...rest } = Util.composableProps<HTMLDivElement>(props, {
      classNames: placement
        ? mx('relative flex flex-col min-w-0 min-h-0', align && ALIGN[align], justify && JUSTIFY[justify])
        : undefined,
    });
    const placed: CSSProperties | undefined = placement && {
      gridColumn: `${placement.col + 1} / span ${placement.colSpan}`,
      gridRow: `${placement.row + 1} / span ${placement.rowSpan}`,
    };
    return (
      <div
        {...rest}
        data-placement={placement && `${placement.col} ${placement.row} ${placement.colSpan} ${placement.rowSpan}`}
        style={{ ...placed, ...style }}
        ref={forwardedRef}
      >
        {children}
      </div>
    );
  },
);

GridViewCell.displayName = 'GridView.Cell';

export { GridViewCell as Cell, GridViewDebug as Debug, GridViewRoot as Root, rectStyle, useGridView };

export type {
  GridViewCellProps as CellProps,
  GridViewDebugProps as DebugProps,
  GridViewLines as Lines,
  GridViewRootProps as RootProps,
};
