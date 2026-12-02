//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
  type PointerEvent,
  type PropsWithChildren,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext } from '@dxos/react-hooks';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';

import { translationKey } from '#translations';

import {
  type Grid,
  type GridAxis,
  type GridBlock,
  type GridCell,
  type GridPath,
  type GridPlacement,
  type GridTrack,
  cellAt,
  distributeTracks,
  evenTracks,
  findGrids,
  gridAt,
  gridTracks,
  isGrid,
  placeCells,
  removeCell,
  replaceGrid,
  resizeTracks,
  serializeGrid,
  setCellContent,
  setTrack,
  splitCell,
} from '../../markdown/index.ts';
import { type GridCellEditor, defaultCellEditors, imageMarkdown } from './cell-editors.tsx';

/** What an edit leaves: the grid, and the cell to select in it when the edit moves the selection. */
type GridChange = { grid: Grid; path?: GridPath };

type GridEditorContextValue = {
  /** The grid being edited; absent when the text holds none. */
  grid: Grid | undefined;
  selected: GridPath | undefined;
  editors: readonly GridCellEditor[];
  onSelect: (path: GridPath | undefined) => void;
  /** Writes back what `edit` makes of the grid as it stands when called. */
  onEdit: (edit: (grid: Grid) => GridChange) => void;
  /** Writes a first grid into text that holds none. */
  onCreate: () => void;
};

const [GridEditorProvider, useGridEditorContext] = createContext<GridEditorContextValue>('GridEditor');

const label = (key: string, count?: number): Theme.Label => [
  key,
  count === undefined ? { ns: translationKey } : { ns: translationKey, count },
];

const samePath = (a: GridPath | undefined, b: GridPath): boolean =>
  a !== undefined && a.length === b.length && a.every((index, at) => index === b[at]);

//
// Root
//

type GridEditorRootProps = PropsWithChildren<{
  /** Text holding a `<Grid>`; the first one is edited and everything around it is kept as written. */
  value: string;
  onChange?: (value: string) => void;
  /** Tried in order for each cell; the first whose `match` accepts the cell's markdown draws it. */
  editors?: readonly GridCellEditor[];
}>;

/**
 * Edits the `<Grid>` in a piece of slide markdown. The text is the state: it is read on every change, and each edit
 * is written straight back over the grid's own range, so the markup and the picture are always the same thing.
 */
const GridEditorRoot = ({ children, value, onChange, editors = defaultCellEditors }: GridEditorRootProps) => {
  const block = useMemo<GridBlock | undefined>(() => findGrids(value)[0], [value]);
  const [selected, setSelected] = useState<GridPath>();

  // Edits read through a ref so a drag, which writes many times between renders, never builds on a stale grid.
  const latest = useRef({ value, block, onChange });
  useLayoutEffect(() => {
    latest.current = { value, block, onChange };
  });

  const handleEdit = useCallback((edit: (grid: Grid) => GridChange) => {
    const { value, block, onChange } = latest.current;
    if (!block) {
      return;
    }
    const { grid, path } = edit(block.grid);
    const next = replaceGrid(value, block, grid);
    latest.current = {
      value: next,
      block: { from: block.from, to: block.from + serializeGrid(grid).length, grid },
      onChange,
    };
    if (path) {
      setSelected(path);
    }
    if (next !== value) {
      onChange?.(next);
    }
  }, []);

  const handleCreate = useCallback(() => {
    const { value, onChange } = latest.current;
    const grid: Grid = {
      cols: evenTracks(1),
      rows: [],
      attributes: {},
      cells: [{ tag: 'cell', attributes: {}, content: '' }],
    };
    onChange?.(
      value.trim().length > 0 ? `${value.replace(/\n*$/, '')}\n\n${serializeGrid(grid)}\n` : serializeGrid(grid),
    );
    setSelected([0]);
  }, []);

  const grid = block?.grid;
  const active = grid && selected && cellAt(grid, selected) ? selected : undefined;

  return (
    <GridEditorProvider
      grid={grid}
      selected={active}
      editors={editors}
      onSelect={setSelected}
      onEdit={handleEdit}
      onCreate={handleCreate}
    >
      {children}
    </GridEditorProvider>
  );
};

GridEditorRoot.displayName = 'GridEditor.Root';

//
// Toolbar
//

const SPLIT_COUNTS = [2, 3, 4] as const;

type GridEditorToolbarProps = Util.ThemedClassName<{}>;

/** The edits that act on the selected cell and the grid around it. */
const GridEditorToolbar = ({ classNames }: GridEditorToolbarProps) => {
  const { grid, selected, onEdit, onCreate } = useGridEditorContext('GridEditor.Toolbar');
  const cell = grid && selected ? cellAt(grid, selected) : undefined;
  const leaf = cell !== undefined && !isGrid(cell.content);
  const blank = leaf && typeof cell.content === 'string' && cell.content.trim().length === 0;
  const hasGrid = grid !== undefined;
  const hasCell = cell !== undefined;
  const selectedKey = selected?.join('.');

  const menu = useMenuBuilder(() => {
    const builder = MenuBuilder.make();
    if (!hasGrid) {
      return builder
        .action(
          'create',
          {
            label: label('grid.create.label'),
            icon: 'ph--grid-four--regular',
            iconOnly: false,
            testId: 'grid-editor.create',
          },
          onCreate,
        )
        .build();
    }

    const path = selectedKey === undefined ? [] : selectedKey.split('.').map(Number);
    const parent = path.slice(0, -1);
    const split = (axis: GridAxis, count: number) => onEdit((grid) => splitCell(grid, path, axis, count));
    const distribute = (axis: GridAxis) => onEdit((grid) => ({ grid: distributeTracks(grid, parent, axis) }));
    const fit = (axis: GridAxis) =>
      onEdit((grid) => {
        const target = gridAt(grid, parent);
        if (!target) {
          return { grid };
        }
        const placement = placeCells(target)[path[path.length - 1]];
        const index = axis === 'cols' ? placement.col : placement.row;
        return { grid: setTrack(grid, parent, axis, index, { unit: 'auto' }) };
      });

    return builder
      .group(
        'split-columns',
        {
          label: label('grid.split-columns.label'),
          icon: 'ph--columns--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          disabled: !leaf,
          testId: 'grid-editor.split-columns',
        },
        (group) => {
          for (const count of SPLIT_COUNTS) {
            group.action(
              `split-columns-${count}`,
              { label: label('grid.split-columns.item', count), testId: `grid-editor.split-columns.${count}` },
              () => split('cols', count),
            );
          }
        },
      )
      .group(
        'split-rows',
        {
          label: label('grid.split-rows.label'),
          icon: 'ph--rows--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          disabled: !leaf,
          testId: 'grid-editor.split-rows',
        },
        (group) => {
          for (const count of SPLIT_COUNTS) {
            group.action(
              `split-rows-${count}`,
              { label: label('grid.split-rows.item', count), testId: `grid-editor.split-rows.${count}` },
              () => split('rows', count),
            );
          }
        },
      )
      .separator('line')
      .action(
        'distribute-columns',
        {
          label: label('grid.distribute-columns.label'),
          icon: 'ph--split-horizontal--regular',
          disabled: !hasCell,
          testId: 'grid-editor.distribute-columns',
        },
        () => distribute('cols'),
      )
      .action(
        'distribute-rows',
        {
          label: label('grid.distribute-rows.label'),
          icon: 'ph--split-vertical--regular',
          disabled: !hasCell,
          testId: 'grid-editor.distribute-rows',
        },
        () => distribute('rows'),
      )
      .action(
        'fit-column',
        {
          label: label('grid.fit-column.label'),
          icon: 'ph--arrows-in-line-horizontal--regular',
          disabled: !hasCell,
          testId: 'grid-editor.fit-column',
        },
        () => fit('cols'),
      )
      .action(
        'fit-row',
        {
          label: label('grid.fit-row.label'),
          icon: 'ph--arrows-in-line-vertical--regular',
          disabled: !hasCell,
          testId: 'grid-editor.fit-row',
        },
        () => fit('rows'),
      )
      .separator('line')
      .action(
        'image',
        { label: label('grid.image.label'), icon: 'ph--image--regular', disabled: !blank, testId: 'grid-editor.image' },
        () => onEdit((grid) => ({ grid: setCellContent(grid, path, imageMarkdown('')) })),
      )
      .action(
        'remove-cell',
        {
          label: label('grid.remove-cell.label'),
          icon: 'ph--trash--regular',
          disabled: !hasCell,
          testId: 'grid-editor.remove-cell',
        },
        () => onEdit((grid) => removeCell(grid, path)),
      )
      .build();
  }, [hasGrid, selectedKey, hasCell, leaf, blank, onEdit, onCreate]);

  return <ActionToolbar {...menu} alwaysActive data-testid='grid-editor.toolbar' classNames={classNames} />;
};

GridEditorToolbar.displayName = 'GridEditor.Toolbar';

//
// Content
//

type GridEditorContentProps = {};

/** The grid itself: every cell in its tracks, with a handle on each boundary between two of them. */
const GridEditorContent = Util.composable<HTMLDivElement, GridEditorContentProps>((props, forwardedRef) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { grid } = useGridEditorContext('GridEditor.Content');
  return (
    <div
      {...Util.composableProps(props, { classNames: 'size-full min-w-0 min-h-0 p-2' })}
      data-testid='grid-editor.content'
      ref={forwardedRef}
    >
      {grid ? (
        <GridView grid={grid} path={[]} />
      ) : (
        <p role='status' className='size-full grid place-items-center text-fg-subtle'>
          {t('grid.empty.message')}
        </p>
      )}
    </div>
  );
});

GridEditorContent.displayName = 'GridEditor.Content';

const trackCss = (track: GridTrack): string => {
  switch (track.unit) {
    case 'auto':
      return 'auto';
    case 'px':
      return `${track.value}px`;
    case 'fr':
      // A floor of zero, so a long word in one cell cannot widen its track past its share.
      return `minmax(0, ${track.value}fr)`;
  }
};

type GridViewProps = { grid: Grid; path: GridPath };

const GridView = ({ grid, path }: GridViewProps) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const placements = useMemo(() => placeCells(grid), [grid]);
  const rows = gridTracks(grid, 'rows');
  const style: CSSProperties = {
    gridTemplateColumns: grid.cols.map(trackCss).join(' '),
    gridTemplateRows: rows.map(trackCss).join(' '),
  };

  return (
    <div ref={setElement} role='grid' className='relative grid size-full min-w-0 min-h-0 gap-2' style={style}>
      {grid.cells.map((cell, index) => (
        <CellView key={index} cell={cell} path={[...path, index]} placement={placements[index]} />
      ))}
      <TrackHandles element={element} grid={grid} path={path} axis='cols' />
      <TrackHandles element={element} grid={grid} path={path} axis='rows' />
    </div>
  );
};

type CellViewProps = { cell: GridCell; path: GridPath; placement: GridPlacement };

const CellView = ({ cell, path, placement }: CellViewProps) => {
  const { selected, editors, onSelect, onEdit } = useGridEditorContext('GridEditor.Cell');
  // Placed explicitly, where the model says the cell lands, so the handles and the cells cannot disagree.
  const style: CSSProperties = {
    gridColumn: `${placement.col + 1} / span ${placement.colSpan}`,
    gridRow: `${placement.row + 1} / span ${placement.rowSpan}`,
  };

  if (isGrid(cell.content)) {
    return (
      <div className='min-w-0 min-h-0' style={style}>
        <GridView grid={cell.content} path={path} />
      </div>
    );
  }

  const content = cell.content;
  const isSelected = samePath(selected, path);
  const Component = editors.find((editor) => editor.match(content))?.component;
  return (
    <div
      role='gridcell'
      aria-selected={isSelected}
      data-selected={isSelected ? '' : undefined}
      data-testid='grid-editor.cell'
      className='min-w-8 min-h-8 overflow-hidden rounded-sm border border-separator bg-base-surface data-[selected]:border-accent-bg'
      style={style}
      onPointerDown={() => onSelect(path)}
      onFocusCapture={() => onSelect(path)}
    >
      {Component && (
        <Component
          content={content}
          selected={isSelected}
          onChange={(content) => onEdit((grid) => ({ grid: setCellContent(grid, path, content) }))}
        />
      )}
    </div>
  );
};

/** The narrowest a drag leaves a track, in the grid's own pixels. */
const MIN_TRACK = 24;

type TrackSizes = { sizes: number[]; gap: number };

/**
 * The tracks of an axis as the browser laid them out. Read from the computed template, which resolves shares and
 * fitted tracks to pixels; the cells are observed as well as the grid, since a boundary can move inside a grid whose
 * own box stays the same.
 */
const useTrackSizes = (element: HTMLElement | null, axis: GridAxis, grid: Grid): TrackSizes => {
  const [state, setState] = useState<TrackSizes>({ sizes: [], gap: 0 });
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const measure = () => {
      const computed = getComputedStyle(element);
      const template = axis === 'cols' ? computed.gridTemplateColumns : computed.gridTemplateRows;
      const sizes = template.split(' ').map(parseFloat).filter(Number.isFinite);
      const gap = parseFloat(axis === 'cols' ? computed.columnGap : computed.rowGap) || 0;
      setState((current) =>
        current.gap === gap &&
        current.sizes.length === sizes.length &&
        current.sizes.every((size, index) => size === sizes[index])
          ? current
          : { sizes, gap },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) {
      observer.observe(child);
    }
    return () => observer.disconnect();
  }, [element, axis, grid]);
  return state;
};

type TrackHandlesProps = { element: HTMLElement | null; grid: Grid; path: GridPath; axis: GridAxis };

type TrackDrag = { index: number; start: number; sizes: readonly [number, number]; scale: number };

/** One handle in each gap between two tracks of an axis; dragging it moves the boundary. */
const TrackHandles = ({ element, grid, path, axis }: TrackHandlesProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { onEdit } = useGridEditorContext('GridEditor.TrackHandles');
  const { sizes, gap } = useTrackSizes(element, axis, grid);
  const drag = useRef<TrackDrag | undefined>(undefined);
  const horizontal = axis === 'cols';

  const handlePointerDown = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    if (!element) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    // The grid may be drawn scaled, as a slide canvas is; the tracks are sized in its own pixels.
    const rect = element.getBoundingClientRect();
    const scale = (horizontal ? rect.width / element.offsetWidth : rect.height / element.offsetHeight) || 1;
    drag.current = {
      index,
      start: horizontal ? event.clientX : event.clientY,
      sizes: [sizes[index], sizes[index + 1]],
      scale,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active) {
      return;
    }
    const total = active.sizes[0] + active.sizes[1];
    if (total <= MIN_TRACK * 2) {
      return;
    }
    const delta = ((horizontal ? event.clientX : event.clientY) - active.start) / active.scale;
    const first = Math.min(Math.max(active.sizes[0] + delta, MIN_TRACK), total - MIN_TRACK);
    onEdit((grid) => ({ grid: resizeTracks(grid, path, axis, active.index, [first, total - first]) }));
  };

  const handlePointerUp = () => {
    drag.current = undefined;
  };

  return sizes.slice(0, -1).map((_, index) => {
    const position = sizes.slice(0, index + 1).reduce((sum, size) => sum + size, 0) + gap * index;
    return (
      <div
        key={index}
        role='separator'
        aria-orientation={horizontal ? 'vertical' : 'horizontal'}
        aria-label={t(horizontal ? 'grid.resize-columns.label' : 'grid.resize-rows.label')}
        data-testid={`grid-editor.handle.${axis}`}
        className={
          horizontal
            ? 'absolute z-10 inset-y-0 cursor-col-resize rounded-full bg-accent-bg opacity-0 hover:opacity-60 active:opacity-100 touch-none'
            : 'absolute z-10 inset-x-0 cursor-row-resize rounded-full bg-accent-bg opacity-0 hover:opacity-60 active:opacity-100 touch-none'
        }
        style={horizontal ? { left: position, width: gap } : { top: position, height: gap }}
        onPointerDown={handlePointerDown(index)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
    );
  });
};

export { GridEditorContent as Content, GridEditorRoot as Root, GridEditorToolbar as Toolbar };

export type {
  GridEditorContentProps as ContentProps,
  GridEditorRootProps as RootProps,
  GridEditorToolbarProps as ToolbarProps,
};
