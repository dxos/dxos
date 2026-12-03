//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type PropsWithChildren,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useFocusGroup } from '@dxos/react-focus';
import { createContext, useComposedRefs } from '@dxos/react-hooks';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  CELL_ALIGNMENTS,
  type CellAlignment,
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
  gridTracks,
  isGrid,
  placeCells,
  removeCell,
  replaceGrid,
  resizeTracks,
  serializeGrid,
  setCellAttribute,
  setCellContent,
  setTrack,
  splitCell,
  trackAt,
} from '../../markdown/index.ts';
import { type GridCellEditor, defaultCellEditors, imageMarkdown } from './cell-editors.tsx';

/** What an edit leaves: the grid, and the cell to select in it when the edit moves the selection. */
type GridChange = { grid: Grid; path?: GridPath };

/** Edits naming the same step in a row are undone together; `within` ends the step after a pause that long, in ms. */
type GridStep = { key: string; within?: number };

/** The text and the selection as they stood before an edit. */
type GridSnapshot = { value: string; selected: GridPath | undefined };

type GridHistory = { undo: GridSnapshot[]; redo: GridSnapshot[]; step?: string; at: number };

const HISTORY_LIMIT = 100;

/** A pause in typing longer than this starts a new step to undo. */
const TYPING_STEP = 1_000;

type GridEditorContextValue = {
  /** The grid being edited; absent when the text holds none. */
  grid: Grid | undefined;
  selected: GridPath | undefined;
  editors: readonly GridCellEditor[];
  onSelect: (path: GridPath | undefined) => void;
  /** Writes back what `edit` makes of the grid as it stands when called. */
  onEdit: (edit: (grid: Grid) => GridChange, step?: GridStep) => void;
  /** Writes a first grid into text that holds none. */
  onCreate: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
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
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });

  // Edits read through a ref so a drag, which writes many times between renders, never builds on a stale grid.
  const latest = useRef({ value, block, selected, onChange });
  useLayoutEffect(() => {
    latest.current = { value, block, selected, onChange };
  });

  const history = useRef<GridHistory>({ undo: [], redo: [], at: 0 });
  // The values written and not yet rendered back; any other value arriving was edited elsewhere.
  const written = useRef<string[]>([]);
  useLayoutEffect(() => {
    const index = written.current.indexOf(value);
    written.current = index < 0 ? [] : written.current.slice(index + 1);
    // Steps recorded against text that has since been edited elsewhere would write over that edit.
    if (index < 0 && history.current.undo.length + history.current.redo.length > 0) {
      history.current = { undo: [], redo: [], at: 0 };
      setDepth({ undo: 0, redo: 0 });
    }
  }, [value]);

  const write = useCallback((next: string, block: GridBlock | undefined, selected: GridPath | undefined) => {
    const { value, onChange } = latest.current;
    latest.current = { value: next, block, selected, onChange };
    setSelected(selected);
    setDepth({ undo: history.current.undo.length, redo: history.current.redo.length });
    if (next !== value) {
      written.current.push(next);
      onChange?.(next);
    }
  }, []);

  const record = useCallback((step?: GridStep) => {
    const { value, selected } = latest.current;
    const log = history.current;
    const now = Date.now();
    const joins =
      step !== undefined && log.step === step.key && (step.within === undefined || now - log.at < step.within);
    if (!joins) {
      log.undo = [...log.undo, { value, selected }].slice(-HISTORY_LIMIT);
    }
    log.redo = [];
    log.step = step?.key;
    log.at = now;
  }, []);

  const handleEdit = useCallback(
    (edit: (grid: Grid) => GridChange, step?: GridStep) => {
      const { value, block, selected } = latest.current;
      if (!block) {
        return;
      }
      const { grid, path } = edit(block.grid);
      const next = replaceGrid(value, block, grid);
      if (next !== value) {
        record(step);
      }
      write(next, { from: block.from, to: block.from + serializeGrid(grid).length, grid }, path ?? selected);
    },
    [record, write],
  );

  const handleCreate = useCallback(() => {
    const { value } = latest.current;
    const grid: Grid = {
      cols: evenTracks(1),
      rows: [],
      attributes: {},
      cells: [{ tag: 'cell', attributes: {}, content: '' }],
    };
    const next =
      value.trim().length > 0 ? `${value.replace(/\n*$/, '')}\n\n${serializeGrid(grid)}\n` : serializeGrid(grid);
    record();
    write(next, findGrids(next)[0], [0]);
  }, [record, write]);

  const restore = useCallback(
    (from: 'undo' | 'redo') => {
      const log = history.current;
      const snapshot = log[from].at(-1);
      if (!snapshot) {
        return;
      }
      const { value, selected } = latest.current;
      const to = from === 'undo' ? 'redo' : 'undo';
      log[from] = log[from].slice(0, -1);
      log[to] = [...log[to], { value, selected }];
      log.step = undefined;
      write(snapshot.value, findGrids(snapshot.value)[0], snapshot.selected);
    },
    [write],
  );
  const handleUndo = useCallback(() => restore('undo'), [restore]);
  const handleRedo = useCallback(() => restore('redo'), [restore]);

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
      canUndo={depth.undo > 0}
      canRedo={depth.redo > 0}
      onUndo={handleUndo}
      onRedo={handleRedo}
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

const ALIGN_ICONS: Record<CellAlignment, string> = {
  start: 'ph--text-align-left--regular',
  center: 'ph--text-align-center--regular',
  end: 'ph--text-align-right--regular',
};

type GridEditorToolbarProps = Util.ThemedClassName<{}>;

/** The edits that act on the selected cell and the grid around it. */
const GridEditorToolbar = ({ classNames }: GridEditorToolbarProps) => {
  const { grid, selected, onEdit, onCreate, canUndo, canRedo, onUndo, onRedo } =
    useGridEditorContext('GridEditor.Toolbar');
  const cell = grid && selected ? cellAt(grid, selected) : undefined;
  const leaf = cell !== undefined && !isGrid(cell.content);
  const blank = leaf && typeof cell.content === 'string' && cell.content.trim().length === 0;
  // A card sets its own text, so only a plain cell takes an alignment.
  const alignable = leaf && cell.tag !== 'card';
  const align = alignable
    ? (CELL_ALIGNMENTS.find((value) => value === cell.attributes.align) ?? CELL_ALIGNMENTS[0])
    : undefined;
  const hasGrid = grid !== undefined;
  const hasCell = cell !== undefined;
  const selectedKey = selected?.join('.');

  const menu = useMenuBuilder(() => {
    const builder = MenuBuilder.make()
      .action(
        'undo',
        {
          label: label('grid.undo.label'),
          icon: 'ph--arrow-counter-clockwise--regular',
          keyBinding: { macos: 'meta+z', windows: 'ctrl+z', linux: 'ctrl+z' },
          disabled: !canUndo,
          testId: 'grid-editor.undo',
        },
        onUndo,
      )
      .action(
        'redo',
        {
          label: label('grid.redo.label'),
          icon: 'ph--arrow-clockwise--regular',
          keyBinding: { macos: 'shift+meta+z', windows: 'shift+ctrl+z', linux: 'shift+ctrl+z' },
          disabled: !canRedo,
          testId: 'grid-editor.redo',
        },
        onRedo,
      )
      .separator('line');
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
    const split = (axis: GridAxis, count: number) => onEdit((grid) => splitCell(grid, path, axis, count));
    const distribute = (axis: GridAxis) =>
      onEdit((grid) => {
        const track = trackAt(grid, path, axis);
        return { grid: track ? distributeTracks(grid, track.path, axis) : grid };
      });
    const fit = (axis: GridAxis) =>
      onEdit((grid) => {
        const track = trackAt(grid, path, axis);
        return { grid: track ? setTrack(grid, track.path, axis, track.index, { unit: 'auto' }) : grid };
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
      .group(
        'align',
        {
          label: label('grid.align.label'),
          iconOnly: true,
          variant: 'toggleGroup',
          selectCardinality: 'single',
          // The group marks the item whose id this is.
          value: align ? `align-${align}` : '',
          disabled: !alignable,
        },
        (group) => {
          for (const value of CELL_ALIGNMENTS) {
            group.action(
              `align-${value}`,
              {
                label: label(`grid.align.${value}.label`),
                icon: ALIGN_ICONS[value],
                checked: align === value,
                disabled: !alignable,
                testId: `grid-editor.align.${value}`,
              },
              // The default is the absence of the attribute, so the markup says only what differs from it.
              () =>
                onEdit((grid) => ({
                  grid: setCellAttribute(grid, path, 'align', value === CELL_ALIGNMENTS[0] ? undefined : value),
                })),
            );
          }
        },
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
  }, [
    hasGrid,
    selectedKey,
    hasCell,
    leaf,
    blank,
    alignable,
    align,
    canUndo,
    canRedo,
    onEdit,
    onCreate,
    onUndo,
    onRedo,
  ]);

  return <ActionToolbar {...menu} alwaysActive data-testid='grid-editor.toolbar' classNames={classNames} />;
};

GridEditorToolbar.displayName = 'GridEditor.Toolbar';

//
// Content
//

type GridEditorContentProps = {
  /** Width over height the grid is drawn at (a slide's is `16 / 9`), fitted inside the space; absent, it fills it. */
  aspectRatio?: number;
};

const CELL_SELECTOR = '[role="gridcell"]';

/**
 * The grid itself: every cell in its tracks, with a handle on each boundary between two of them. The arrow keys move
 * between the cells; Enter goes into a cell's editor and Escape comes back out to the cell.
 */
const GridEditorContent = Util.composable<HTMLDivElement, GridEditorContentProps>(
  ({ aspectRatio, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { grid, onUndo, onRedo } = useGridEditorContext('GridEditor.Content');
    const { ref: focusRef, ...focusGroup } = useFocusGroup({
      axis: 'grid',
      itemSelector: CELL_SELECTOR,
      memorizeCurrent: true,
    });
    const ref = useComposedRefs(forwardedRef, focusRef);

    // Taken before a cell's editor sees it, so one history answers the key wherever focus is in the grid.
    const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
      const modifier = (event.metaKey || event.ctrlKey) && !event.altKey;
      const key = event.key.toLowerCase();
      if (!modifier || (key !== 'z' && key !== 'y')) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (key === 'y' || event.shiftKey) {
        onRedo();
      } else {
        onUndo();
      }
    };

    return (
      <div
        {...Util.composableProps(props, {
          // A size container, so a grid held to a ratio can be measured against the space it has to fit.
          classNames: 'grid place-items-center size-full min-w-0 min-h-0 p-2 [container-type:size]',
        })}
        {...focusGroup}
        data-testid='grid-editor.content'
        onKeyDownCapture={handleKeyDownCapture}
        ref={ref}
      >
        {grid ? (
          <GridView grid={grid} path={[]} aspectRatio={aspectRatio} />
        ) : (
          <p role='status' className='size-full grid place-items-center text-fg-subtle'>
            {t('grid.empty.message')}
          </p>
        )}
      </div>
    );
  },
);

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

type GridViewProps = { grid: Grid; path: GridPath; aspectRatio?: number };

const GridView = ({ grid, path, aspectRatio }: GridViewProps) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const placements = useMemo(() => placeCells(grid), [grid]);
  const rows = gridTracks(grid, 'rows');
  const style: CSSProperties = {
    gridTemplateColumns: grid.cols.map(trackCss).join(' '),
    gridTemplateRows: rows.map(trackCss).join(' '),
    // As wide as the space allows without the ratio making it taller than the space.
    ...(aspectRatio !== undefined && { aspectRatio, width: `min(100cqw, 100cqh * ${aspectRatio})` }),
  };

  return (
    <div
      ref={setElement}
      role='grid'
      className={mx('relative grid min-w-0 min-h-0 gap-2', aspectRatio === undefined && 'size-full')}
      style={style}
    >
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

  return <LeafCell content={cell.content} attributes={cell.attributes} path={path} style={style} />;
};

type LeafCellProps = { content: string; attributes: Record<string, string>; path: GridPath; style: CSSProperties };

const LeafCell = ({ content, attributes, path, style }: LeafCellProps) => {
  const { selected, editors, onSelect, onEdit } = useGridEditorContext('GridEditor.Cell');
  // A stop of its own for the arrow keys: Enter goes into the editor and Escape returns here.
  const focusGroup = useFocusGroup({ tabBehavior: 'limited' });
  const isSelected = samePath(selected, path);
  const Component = editors.find((editor) => editor.match(content))?.component;
  const step = `cell:${path.join('.')}`;
  return (
    <div
      {...focusGroup}
      role='gridcell'
      tabIndex={0}
      aria-selected={isSelected}
      data-testid='grid-editor.cell'
      data-align={attributes.align}
      className={mx(
        'min-w-8 min-h-8 overflow-hidden rounded-sm border border-separator bg-base-surface outline-none',
        'aria-selected:border-focus data-[align=center]:text-center data-[align=end]:text-end',
      )}
      style={style}
      onPointerDown={() => onSelect(path)}
      onFocusCapture={() => onSelect(path)}
    >
      {Component && (
        <Component
          content={content}
          attributes={attributes}
          selected={isSelected}
          onAttributeChange={(name, value) => onEdit((grid) => ({ grid: setCellAttribute(grid, path, name, value) }))}
          onChange={(content) =>
            onEdit((grid) => ({ grid: setCellContent(grid, path, content) }), { key: step, within: TYPING_STEP })
          }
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

type TrackDrag = { index: number; start: number; sizes: readonly [number, number]; scale: number; step: GridStep };

/** One handle in each gap between two tracks of an axis; dragging it moves the boundary. */
const TrackHandles = ({ element, grid, path, axis }: TrackHandlesProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { onEdit } = useGridEditorContext('GridEditor.TrackHandles');
  const { sizes, gap } = useTrackSizes(element, axis, grid);
  const drag = useRef<TrackDrag | undefined>(undefined);
  const drags = useRef(0);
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
      // Every move of one drag is the same step, so undo puts the boundary back where the drag found it.
      step: { key: `drag:${axis}:${path.join('.')}:${index}:${++drags.current}` },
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
    onEdit((grid) => ({ grid: resizeTracks(grid, path, axis, active.index, [first, total - first]) }), active.step);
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
