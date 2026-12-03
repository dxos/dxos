//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type PropsWithChildren,
  type SetStateAction,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useFocusGroup } from '@dxos/react-focus';
import { createContext, useComposedRefs, useControllableState } from '@dxos/react-hooks';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  CELL_ROLES,
  type CellRole,
  type Grid,
  type GridAxis,
  type GridBlock,
  type GridBoundary,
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
  leafPaths,
  placeCells,
  removeCells,
  replaceGrid,
  resizeTracks,
  serializeGrid,
  setCellAttribute,
  setCellContent,
  setTrack,
  splitCell,
  trackAt,
  trackBoundaries,
} from '../../markdown/index.ts';
import { CANVAS, theme } from '../MarkdownSlide/theme.ts';
import { slideThemeClasses, useSlideThemeStyle } from '../SlideTheme/index.ts';
import { type GridCellEditor, defaultCellEditors, imageMarkdown } from './cell-editors.tsx';

/** What an edit leaves: the grid, and the cell to select in it when the edit moves the selection. */
type GridChange = { grid: Grid; path?: GridPath };

/** Edits naming the same step in a row are undone together; `within` ends the step after a pause that long, in ms. */
type GridStep = { key: string; within?: number };

/** The text and the selection as they stood before an edit. */
type GridSnapshot = { value: string; selection: readonly GridPath[] };

type GridHistory = { undo: GridSnapshot[]; redo: GridSnapshot[]; step?: string; at: number };

const HISTORY_LIMIT = 100;

/** A pause in typing longer than this starts a new step to undo. */
const TYPING_STEP = 1_000;

/** The smallest a cell's text is made to fit, in canvas pixels. */
const MIN_FONT_SIZE = 24;

type GridEditorContextValue = {
  /** The whole text, which is what a slide is presented from. */
  value: string;
  /** The grid being edited; absent when the text holds none. */
  grid: Grid | undefined;
  /** Whether the slide is drawn as presented, in place of the grid to edit. */
  preview: boolean;
  onPreviewChange: (preview: boolean) => void;
  /** The cells selected, the last of them the one the keys and the edits of a single cell act on. */
  selection: readonly GridPath[];
  editors: readonly GridCellEditor[];
  /** The size a cell of each role draws its text at, in canvas pixels. */
  fontSizes: Record<CellRole, number>;
  /** The smallest text is made so that it fits its cell; absent, it is never made smaller. */
  minFontSize: number | undefined;
  onSelect: Dispatch<SetStateAction<readonly GridPath[]>>;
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

/** The box the grid is drawn in, which what floats beside a cell stays inside, clear of the toolbar over the grid. */
const [GridBoundaryProvider, useGridBoundary] = createContext<{ boundary: HTMLElement | null }>('GridEditor.Content');

const label = (key: string, count?: number): Theme.Label => [
  key,
  count === undefined ? { ns: translationKey } : { ns: translationKey, count },
];

/** What a cell is for: the role it states, or the body of the slide when it states none the dialect knows. */
const cellRole = (attributes: Record<string, string>): CellRole =>
  CELL_ROLES.find((role) => role === attributes.role) ?? CELL_ROLES[0];

const NO_SELECTION: readonly GridPath[] = [];

const samePath = (a: GridPath, b: GridPath): boolean =>
  a.length === b.length && a.every((index, at) => index === b[at]);

const hasPath = (paths: readonly GridPath[], path: GridPath): boolean => paths.some((other) => samePath(other, path));

const withoutPath = (paths: readonly GridPath[], path: GridPath): readonly GridPath[] =>
  paths.filter((other) => !samePath(other, path));

/** The selection of `path` alone. */
const selectOnly =
  (path: GridPath) =>
  (selection: readonly GridPath[]): readonly GridPath[] =>
    selection.length === 1 && samePath(selection[0], path) ? selection : [path];

/** The selection with `path` the last of it: among the others when it is one of them, else alone. */
const selectLast =
  (path: GridPath) =>
  (selection: readonly GridPath[]): readonly GridPath[] => {
    if (!hasPath(selection, path)) {
      return [path];
    }
    return samePath(selection[selection.length - 1], path) ? selection : [...withoutPath(selection, path), path];
  };

/** Shift, Cmd or Ctrl held with a click, which then adds to the selection or takes from it. */
const isModified = (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): boolean =>
  event.shiftKey || event.metaKey || event.ctrlKey;

const pathKey = (path: GridPath): string => path.join('.');

const cellPath = (cell: HTMLElement): GridPath | undefined => cell.dataset.path?.split('.').map(Number);

//
// Root
//

type GridEditorRootProps = PropsWithChildren<{
  /** Text holding a `<Grid>`; the first one is edited and everything around it is kept as written. */
  value: string;
  onChange?: (value: string) => void;
  /** Tried in order for each cell; the first whose `match` accepts the cell's markdown draws it. */
  editors?: readonly GridCellEditor[];
  /** Makes a cell's text smaller, down to `minFontSize`, when it would not otherwise fit the cell. */
  autoSize?: boolean;
  /**
   * The size a cell of each role draws its text at, in the slide canvas's pixels, so text keeps its size against the
   * grid as the grid is drawn larger or smaller; a role left out takes the slide theme's.
   */
  fontSizes?: Partial<Record<CellRole, number>>;
  /** The smallest `autoSize` makes it, in the same pixels. */
  minFontSize?: number;
  /** Draws the slide as it is presented, in place of the grid to edit; the toolbar's toggle changes it. */
  preview?: boolean;
  defaultPreview?: boolean;
  onPreviewChange?: (preview: boolean) => void;
}>;

/**
 * Edits the `<Grid>` in a piece of slide markdown. The text is the state: it is read on every change, and each edit
 * is written straight back over the grid's own range, so the markup and the picture are always the same thing.
 */
const GridEditorRoot = ({
  children,
  value,
  onChange,
  editors = defaultCellEditors,
  autoSize = true,
  fontSizes: fontSizesProp,
  minFontSize = MIN_FONT_SIZE,
  preview: previewProp,
  defaultPreview = false,
  onPreviewChange,
}: GridEditorRootProps) => {
  const [preview = false, setPreview] = useControllableState({
    prop: previewProp,
    defaultProp: defaultPreview,
    onChange: onPreviewChange,
  });
  const fontSizes = useMemo(() => ({ ...theme.cellText, ...fontSizesProp }), [fontSizesProp]);
  const block = useMemo<GridBlock | undefined>(() => findGrids(value)[0], [value]);
  const [selection, setSelection] = useState(NO_SELECTION);
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });

  // Edits read through a ref so a drag, which writes many times between renders, never builds on a stale grid.
  const latest = useRef({ value, block, selection, onChange });
  useLayoutEffect(() => {
    latest.current = { value, block, selection, onChange };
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

  const write = useCallback((next: string, block: GridBlock | undefined, selection: readonly GridPath[]) => {
    const { value, onChange } = latest.current;
    latest.current = { value: next, block, selection, onChange };
    setSelection(selection);
    setDepth({ undo: history.current.undo.length, redo: history.current.redo.length });
    if (next !== value) {
      written.current.push(next);
      onChange?.(next);
    }
  }, []);

  const record = useCallback((step?: GridStep) => {
    const { value, selection } = latest.current;
    const log = history.current;
    const now = Date.now();
    const joins =
      step !== undefined && log.step === step.key && (step.within === undefined || now - log.at < step.within);
    if (!joins) {
      log.undo = [...log.undo, { value, selection }].slice(-HISTORY_LIMIT);
    }
    log.redo = [];
    log.step = step?.key;
    log.at = now;
  }, []);

  const handleEdit = useCallback(
    (edit: (grid: Grid) => GridChange, step?: GridStep) => {
      const { value, block, selection } = latest.current;
      if (!block) {
        return;
      }
      const { grid, path } = edit(block.grid);
      const next = replaceGrid(value, block, grid);
      if (next !== value) {
        record(step);
      }
      write(next, { from: block.from, to: block.from + serializeGrid(grid).length, grid }, path ? [path] : selection);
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
    write(next, findGrids(next)[0], [[0]]);
  }, [record, write]);

  const restore = useCallback(
    (from: 'undo' | 'redo') => {
      const log = history.current;
      const snapshot = log[from].at(-1);
      if (!snapshot) {
        return;
      }
      const { value, selection } = latest.current;
      const to = from === 'undo' ? 'redo' : 'undo';
      log[from] = log[from].slice(0, -1);
      log[to] = [...log[to], { value, selection }];
      log.step = undefined;
      write(snapshot.value, findGrids(snapshot.value)[0], snapshot.selection);
    },
    [write],
  );
  const handleUndo = useCallback(() => restore('undo'), [restore]);
  const handleRedo = useCallback(() => restore('redo'), [restore]);

  const grid = block?.grid;
  // A cell that an edit elsewhere took away is no longer selected.
  const active = useMemo(
    () => (grid ? selection.filter((path) => cellAt(grid, path) !== undefined) : NO_SELECTION),
    [grid, selection],
  );

  return (
    <GridEditorProvider
      value={value}
      grid={grid}
      preview={preview}
      onPreviewChange={setPreview}
      selection={active}
      editors={editors}
      fontSizes={fontSizes}
      minFontSize={autoSize ? minFontSize : undefined}
      onSelect={setSelection}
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

type GridEditorToolbarProps = Util.ThemedClassName<{}>;

/** The edits that act on the selected cells and the grids around them. */
const GridEditorToolbar = ({ classNames }: GridEditorToolbarProps) => {
  const { grid, preview, selection, onPreviewChange, onEdit, onCreate, canUndo, canRedo, onUndo, onRedo } =
    useGridEditorContext('GridEditor.Toolbar');
  // The slide as presented has no cell to act on.
  const cells = grid && !preview ? selection.flatMap((path) => cellAt(grid, path) ?? []) : [];
  // A split gives a cell a grid of its own, and the selection goes into it, so one cell at a time.
  const splittable = cells.length === 1 && !isGrid(cells[0].content);
  const blank =
    cells.length > 0 && cells.every((cell) => typeof cell.content === 'string' && cell.content.trim().length === 0);
  const hasGrid = grid !== undefined;
  const hasCell = cells.length > 0;
  const selectionKey = selection.map(pathKey).join(' ');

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
    const withPreview = (builder: MenuBuilder) =>
      builder
        .separator('gap')
        .action(
          'preview',
          {
            label: label('grid.preview.label'),
            icon: 'ph--presentation--regular',
            variant: 'toggle',
            checked: preview,
            testId: 'grid-editor.preview',
          },
          () => onPreviewChange(!preview),
        )
        .build();
    if (!hasGrid) {
      return withPreview(
        builder.action(
          'create',
          {
            label: label('grid.create.label'),
            icon: 'ph--grid-four--regular',
            iconOnly: false,
            disabled: preview,
            testId: 'grid-editor.create',
          },
          onCreate,
        ),
      );
    }

    const paths: GridPath[] =
      selectionKey.length === 0 ? [] : selectionKey.split(' ').map((key) => key.split('.').map(Number));
    const path = paths[paths.length - 1] ?? [];
    const split = (axis: GridAxis, count: number) => onEdit((grid) => splitCell(grid, path, axis, count));
    // None of these moves a cell, so every selected cell is still where its path says after the one before it.
    const each = (edit: (grid: Grid, path: GridPath) => Grid) =>
      onEdit((grid) => ({ grid: paths.reduce((grid, path) => edit(grid, path), grid) }));
    const distribute = (axis: GridAxis) =>
      each((grid, path) => {
        const track = trackAt(grid, path, axis);
        return track ? distributeTracks(grid, track.path, axis) : grid;
      });
    const fit = (axis: GridAxis) =>
      each((grid, path) => {
        const track = trackAt(grid, path, axis);
        return track ? setTrack(grid, track.path, axis, track.index, { unit: 'auto' }) : grid;
      });

    return withPreview(
      builder
        .group(
          'split-columns',
          {
            label: label('grid.split-columns.label'),
            icon: 'ph--columns--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: !splittable,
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
            disabled: !splittable,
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
          {
            label: label('grid.image.label'),
            icon: 'ph--image--regular',
            disabled: !blank,
            testId: 'grid-editor.image',
          },
          () => each((grid, path) => setCellContent(grid, path, imageMarkdown(''))),
        )
        .action(
          'remove-cell',
          {
            label: label('grid.remove-cell.label'),
            icon: 'ph--trash--regular',
            disabled: !hasCell,
            testId: 'grid-editor.remove-cell',
          },
          () => onEdit((grid) => removeCells(grid, paths)),
        ),
    );
  }, [
    hasGrid,
    preview,
    selectionKey,
    hasCell,
    splittable,
    blank,
    canUndo,
    canRedo,
    onPreviewChange,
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
    const { grid, selection, onSelect, onUndo, onRedo } = useGridEditorContext('GridEditor.Content');
    const { ref: focusRef, ...focusGroup } = useFocusGroup({
      axis: 'grid',
      itemSelector: CELL_SELECTOR,
      memorizeCurrent: true,
    });
    const [boundary, setBoundary] = useState<HTMLElement | null>(null);
    const ref = useComposedRefs(forwardedRef, focusRef, setBoundary);

    // A modified click takes a cell into the selection, or out of it, in place of putting the caret in the cell.
    const handleMouseDownCapture = (event: MouseEvent<HTMLDivElement>) => {
      const cell = event.target instanceof Element ? event.target.closest<HTMLElement>(CELL_SELECTOR) : null;
      const path = cell ? cellPath(cell) : undefined;
      if (!cell || !path || event.button !== 0 || !isModified(event)) {
        return;
      }
      // In the cell being typed in, the same click extends the selection of its text.
      const active = cell.ownerDocument.activeElement;
      if (active !== cell && cell.contains(active)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const next = hasPath(selection, path) ? withoutPath(selection, path) : [...selection, path];
      if (next.length === 0) {
        return;
      }
      onSelect(next);
      // Focus goes to a selected cell itself, so the keys act on the selection and on no cell's text.
      const last = pathKey(next[next.length - 1]);
      boundary?.querySelector<HTMLElement>(`${CELL_SELECTOR}[data-path="${last}"]`)?.focus();
    };

    // Taken before a cell's editor sees it, so one history answers the key wherever focus is in the grid.
    const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
      const modifier = (event.metaKey || event.ctrlKey) && !event.altKey;
      const key = event.key.toLowerCase();
      // With focus on a cell, and not in its text, the keys act on the selection.
      const path = event.target instanceof HTMLElement && event.target.matches(CELL_SELECTOR) && cellPath(event.target);
      if (grid && path && modifier && key === 'a') {
        event.preventDefault();
        onSelect([...withoutPath(leafPaths(grid), path), path]);
        return;
      }
      if (path && key === 'escape' && selection.length > 1) {
        event.preventDefault();
        onSelect([path]);
        return;
      }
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
          classNames: 'grid place-items-center size-full min-w-0 min-h-0 p-2 bg-deck-surface [container-type:size]',
        })}
        {...focusGroup}
        data-testid='grid-editor.content'
        onMouseDownCapture={handleMouseDownCapture}
        onKeyDownCapture={handleKeyDownCapture}
        ref={ref}
      >
        {grid ? (
          <GridBoundaryProvider boundary={boundary}>
            <GridView grid={grid} path={[]} aspectRatio={aspectRatio} />
          </GridBoundaryProvider>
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

/** The share of the slide canvas one pixel of `element` is, for what is drawn in it in canvas pixels. */
const useCanvasScale = (element: HTMLElement | null): number => {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const measure = () => {
      const next = Math.min(element.clientWidth / CANVAS.width, element.clientHeight / CANVAS.height);
      if (next > 0) {
        setScale(next);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return scale;
};

type GridStyle = CSSProperties & { '--grid-canvas-scale'?: number };

const GridView = ({ grid, path, aspectRatio }: GridViewProps) => {
  const { preview, selection } = useGridEditorContext('GridEditor.Grid');
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const isRoot = path.length === 0;
  const scale = useCanvasScale(isRoot ? element : null);
  const themeStyle = useSlideThemeStyle();
  const placements = useMemo(() => placeCells(grid), [grid]);
  const rows = gridTracks(grid, 'rows');
  const cols = useTrackSizes(element, 'cols', grid);
  const measuredRows = useTrackSizes(element, 'rows', grid);
  const style: GridStyle = {
    gridTemplateColumns: grid.cols.map(trackCss).join(' '),
    gridTemplateRows: rows.map(trackCss).join(' '),
    // As wide as the space allows without the ratio making it taller than the space.
    ...(aspectRatio !== undefined && { aspectRatio, width: `min(100cqw, 100cqh * ${aspectRatio})` }),
    // The slide's theme in both modes, so a cell looks the same edited as presented.
    ...(isRoot && { ...themeStyle, '--grid-canvas-scale': scale }),
  };

  return (
    <div
      ref={setElement}
      role='grid'
      aria-multiselectable
      // Presented, the grid is a slide to look at: nothing in it takes focus or a click.
      inert={isRoot && preview}
      className={mx(
        // No gap, so tracks share the grid's whole size and the same share is the same line in two grids of one size.
        'relative grid min-w-0 min-h-0',
        aspectRatio === undefined && 'size-full',
        // The size a cell's text is measured against, as a slide's is against its canvas.
        isRoot && '[container-type:size]',
        // The cells are see-through, so the slide's own background shows through all of them.
        isRoot && slideThemeClasses,
      )}
      style={style}
    >
      {grid.cells.map((cell, index) => (
        <CellView key={index} cell={cell} path={[...path, index]} placement={placements[index]} />
      ))}
      {!preview && (
        <>
          {grid.cells.map(
            (cell, index) =>
              !isGrid(cell.content) && (
                <CellFrame key={index} placement={placements[index]} selected={hasPath(selection, [...path, index])} />
              ),
          )}
          <TrackHandles element={element} grid={grid} path={path} axis='cols' tracks={cols} cross={measuredRows} />
          <TrackHandles element={element} grid={grid} path={path} axis='rows' tracks={measuredRows} cross={cols} />
        </>
      )}
    </div>
  );
};

/** The tracks a cell covers, stated outright where the model says it lands, so the handles and the cells cannot disagree. */
const placementStyle = ({ col, row, colSpan, rowSpan }: GridPlacement): CSSProperties => ({
  gridColumn: `${col + 1} / span ${colSpan}`,
  gridRow: `${row + 1} / span ${rowSpan}`,
});

type CellFrameProps = { placement: GridPlacement; selected: boolean };

/**
 * The lines around a cell, out of the grid's flow so the cells are laid out the same with them as without. A frame
 * starts a line's width before its tracks, so two cells share one line; a selected cell's stands over its neighbours'.
 */
const CellFrame = ({ placement, selected }: CellFrameProps) => (
  <div
    aria-hidden
    data-testid='grid-editor.frame'
    data-selected={selected || undefined}
    className={mx(
      'absolute -top-px -start-px bottom-0 end-0 pointer-events-none border border-(--slide-separator)',
      'data-[selected]:z-[1] data-[selected]:border-focus',
    )}
    style={placementStyle(placement)}
  />
);

type CellViewProps = { cell: GridCell; path: GridPath; placement: GridPlacement };

const CellView = ({ cell, path, placement }: CellViewProps) => {
  const style = placementStyle(placement);

  if (isGrid(cell.content)) {
    return (
      <div className='min-w-0 min-h-0' style={style}>
        <GridView grid={cell.content} path={path} />
      </div>
    );
  }

  return <LeafCell content={cell.content} tag={cell.tag} attributes={cell.attributes} path={path} style={style} />;
};

type LeafCellProps = Pick<GridCell, 'tag' | 'attributes'> & { content: string; path: GridPath; style: CSSProperties };

const LeafCell = ({ content, tag, attributes, path, style }: LeafCellProps) => {
  const { preview, selection, editors, fontSizes, minFontSize, onSelect, onEdit } =
    useGridEditorContext('GridEditor.Cell');
  const { boundary } = useGridBoundary('GridEditor.Cell');
  const role = cellRole(attributes);
  const fontSize = fontSizes[role];
  // A stop of its own for the arrow keys: Enter goes into the editor and Escape returns here.
  const focusGroup = useFocusGroup({ tabBehavior: 'limited' });
  const isSelected = !preview && hasPath(selection, path);
  const Component = editors.find((editor) => editor.match(content))?.component;
  const step = `cell:${path.join('.')}`;
  return (
    <div
      {...focusGroup}
      role='gridcell'
      tabIndex={0}
      aria-selected={isSelected}
      data-testid='grid-editor.cell'
      data-path={pathKey(path)}
      data-align={attributes.align}
      data-role={role}
      className={mx(
        'relative min-w-8 min-h-8 overflow-hidden outline-none',
        'data-[align=center]:text-center data-[align=end]:text-end data-[role=header]:[--grid-cell-leading:1.25]',
      )}
      style={style}
      onPointerDown={(event) => !isModified(event) && onSelect(selectOnly(path))}
      // Focus arriving on one of several selected cells leaves the others selected.
      onFocusCapture={() => onSelect(selectLast(path))}
    >
      {Component && (
        <Component
          content={content}
          tag={tag}
          attributes={attributes}
          // A cell shows controls of its own only while it is the one cell selected.
          selected={isSelected && selection.length === 1}
          preview={preview}
          fontSize={fontSize}
          minFontSize={Math.min(minFontSize ?? fontSize, fontSize)}
          boundary={boundary}
          onAttributeChange={(name, value) => onEdit((grid) => ({ grid: setCellAttribute(grid, path, name, value) }))}
          onChange={(content) =>
            onEdit((grid) => ({ grid: setCellContent(grid, path, content) }), { key: step, within: TYPING_STEP })
          }
        />
      )}
    </div>
  );
};

/** The narrowest a drag leaves the tracks of a cell, in the grid's own pixels. */
const MIN_TRACK = 24;

/** How near the middle, or a line of another grid, a dragged boundary is taken to it, in screen pixels. */
const SNAP_DISTANCE = 8;

/** How wide a boundary's handle is, centred on the line two cells share. */
const HANDLE_SIZE = 8;

/** The width of the line between two cells, which a cell's frame draws that far before the tracks the cell covers. */
const BORDER = 1;

type TrackSizes = { sizes: number[] };

/** The tracks of an axis in the grid's own pixels, from the computed template, which resolves every unit. */
const measureTracks = (element: HTMLElement, axis: GridAxis): number[] => {
  const computed = getComputedStyle(element);
  const template = axis === 'cols' ? computed.gridTemplateColumns : computed.gridTemplateRows;
  return template.split(' ').map(parseFloat).filter(Number.isFinite);
};

/** How many screen pixels one of the grid's own is: the grid may be drawn scaled, as a slide canvas is. */
const gridScale = (element: HTMLElement, axis: GridAxis): number => {
  const rect = element.getBoundingClientRect();
  return (axis === 'cols' ? rect.width / element.offsetWidth : rect.height / element.offsetHeight) || 1;
};

/**
 * Where the tracks of every other grid under `root` start and end along an axis, in the viewport. The grids inside
 * `grid` are left out: their lines move with the boundary being dragged.
 */
const snapLines = (root: HTMLElement, grid: HTMLElement, axis: GridAxis): number[] =>
  [...root.querySelectorAll<HTMLElement>('[role="grid"]')]
    .filter((other) => !grid.contains(other))
    .flatMap((other) => {
      const rect = other.getBoundingClientRect();
      const scale = gridScale(other, axis);
      const start = axis === 'cols' ? rect.left : rect.top;
      return measureTracks(other, axis).reduce(
        (lines, size) => [...lines, lines[lines.length - 1] + size * scale],
        [start],
      );
    });

/**
 * The tracks of an axis as the browser laid them out. Read from the computed template, which resolves shares and
 * fitted tracks to pixels; the cells are observed as well as the grid, since a boundary can move inside a grid whose
 * own box stays the same.
 */
const useTrackSizes = (element: HTMLElement | null, axis: GridAxis, grid: Grid): TrackSizes => {
  const [state, setState] = useState<TrackSizes>({ sizes: [] });
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const measure = () => {
      const sizes = measureTracks(element, axis);
      setState((current) =>
        current.sizes.length === sizes.length && current.sizes.every((size, index) => size === sizes[index])
          ? current
          : { sizes },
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

const sum = (sizes: readonly number[]): number => sizes.reduce((total, size) => total + size, 0);

/** Where track `index` starts, from the start of the grid. */
const trackStart = ({ sizes }: TrackSizes, index: number): number => sum(sizes.slice(0, index));

type TrackHandlesProps = {
  element: HTMLElement | null;
  grid: Grid;
  path: GridPath;
  axis: GridAxis;
  /** The axis's tracks as laid out, and those of the other axis, which a handle is drawn along. */
  tracks: TrackSizes;
  cross: TrackSizes;
};

type TrackDrag = {
  boundary: GridBoundary;
  start: number;
  /** The tracks the boundary sizes, as they measured when the drag began. */
  sizes: readonly number[];
  scale: number;
  /** Where the first of those tracks starts, and the lines of the other grids, in the viewport. */
  origin: number;
  lines: readonly number[];
  step: GridStep;
};

/**
 * A handle on each boundary between cells of an axis, along the cells that end on it. Dragging one moves the boundary
 * between the cells either side: where a cell spans several tracks they are sized together, in proportion.
 */
const TrackHandles = ({ element, grid, path, axis, tracks, cross }: TrackHandlesProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { onEdit } = useGridEditorContext('GridEditor.TrackHandles');
  const { boundary: root } = useGridBoundary('GridEditor.TrackHandles');
  const boundaries = useMemo(() => trackBoundaries(grid, axis), [grid, axis]);
  const drag = useRef<TrackDrag | undefined>(undefined);
  const drags = useRef(0);
  const horizontal = axis === 'cols';

  const handlePointerDown = (boundary: GridBoundary) => (event: PointerEvent<HTMLDivElement>) => {
    if (!element) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = element.getBoundingClientRect();
    const scale = gridScale(element, axis);
    drag.current = {
      boundary,
      start: horizontal ? event.clientX : event.clientY,
      sizes: tracks.sizes.slice(boundary.tracks.from, boundary.tracks.to + 1),
      scale,
      origin: (horizontal ? rect.left : rect.top) + trackStart(tracks, boundary.tracks.from) * scale,
      lines: root ? snapLines(root, element, axis) : [],
      // Every move of one drag is the same step, so undo puts the boundary back where the drag found it.
      step: { key: `drag:${axis}:${path.join('.')}:${boundary.index}:${++drags.current}` },
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active) {
      return;
    }
    const { index, tracks: run } = active.boundary;
    const before = active.sizes.slice(0, index - run.from + 1);
    const after = active.sizes.slice(index - run.from + 1);
    const [beforeSize, afterSize] = [sum(before), sum(after)];
    const total = beforeSize + afterSize;
    if (!(beforeSize > 0) || !(afterSize > 0) || total <= MIN_TRACK * 2) {
      return;
    }

    const delta = ((horizontal ? event.clientX : event.clientY) - active.start) / active.scale;
    const dragged = Math.min(Math.max(beforeSize + delta, MIN_TRACK), total - MIN_TRACK);
    const middle = total / 2;
    // The middle first, so it wins a tie with a line as near.
    const targets = [middle, ...active.lines.map((line) => (line - active.origin) / active.scale)].filter(
      (target) => target >= MIN_TRACK && target <= total - MIN_TRACK,
    );
    const snap = targets.reduce<number | undefined>(
      (nearest, target) =>
        Math.abs(dragged - target) <= SNAP_DISTANCE / active.scale &&
        (nearest === undefined || Math.abs(dragged - target) < Math.abs(dragged - nearest))
          ? target
          : nearest,
      undefined,
    );
    const size = snap ?? dragged;
    const sizes = [
      ...before.map((track) => (track * size) / beforeSize),
      ...after.map((track) => (track * (total - size)) / afterSize),
    ];
    onEdit(
      (grid) => ({
        grid:
          // Two tracks that are the whole axis are written as even, which they then stay at any size.
          snap === middle && active.sizes.length === 2 && tracks.sizes.length === 2
            ? distributeTracks(grid, path, axis)
            : resizeTracks(grid, path, axis, run.from, sizes, { exact: snap !== undefined }),
      }),
      active.step,
    );
  };

  const handlePointerUp = () => {
    drag.current = undefined;
  };

  if (tracks.sizes.length === 0 || cross.sizes.length === 0) {
    return null;
  }

  return boundaries.flatMap((boundary) => {
    const position = trackStart(tracks, boundary.index + 1) - (HANDLE_SIZE + BORDER) / 2;
    return boundary.extents
      .filter((extent) => extent.to < cross.sizes.length)
      .map((extent) => {
        // As long as the frames of the cells it divides, which start a line before their tracks.
        const from = trackStart(cross, extent.from) - BORDER;
        const length = trackStart(cross, extent.to) + cross.sizes[extent.to] - from;
        return (
          <div
            key={`${boundary.index}:${extent.from}`}
            role='separator'
            aria-orientation={horizontal ? 'vertical' : 'horizontal'}
            aria-label={t(horizontal ? 'grid.resize-columns.label' : 'grid.resize-rows.label')}
            data-testid={`grid-editor.handle.${axis}`}
            className={mx(
              'absolute z-10 rounded-full bg-accent-bg opacity-0 hover:opacity-60 active:opacity-100 touch-none',
              horizontal ? 'cursor-col-resize' : 'cursor-row-resize',
            )}
            style={
              horizontal
                ? { left: position, width: HANDLE_SIZE, top: from, height: length }
                : { top: position, height: HANDLE_SIZE, left: from, width: length }
            }
            onPointerDown={handlePointerDown(boundary)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        );
      });
  });
};

export { GridEditorContent as Content, GridEditorRoot as Root, GridEditorToolbar as Toolbar };

export type {
  GridEditorContentProps as ContentProps,
  GridEditorRootProps as RootProps,
  GridEditorToolbarProps as ToolbarProps,
};
