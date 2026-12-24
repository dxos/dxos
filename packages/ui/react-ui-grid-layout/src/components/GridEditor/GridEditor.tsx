//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
  type Dispatch,
  Fragment,
  type KeyboardEvent,
  type PointerEvent,
  type PropsWithChildren,
  type ReactNode,
  type SetStateAction,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext, useComposedRefs, useControllableState } from '@dxos/react-hooks';
import {
  ActionMenu,
  ActionToolbar,
  type MenuAction,
  MenuBuilder,
  createMenuAction,
  useMenuBuilder,
} from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  type Grid,
  type GridAxis,
  type GridCell,
  type GridCellAlign,
  type GridPath,
  type GridTrack,
  type Placement,
  REM_SIZE,
  type SizedGrid,
  SNAP_DISTANCE,
  addGridCell,
  distributeGridTracks,
  fillGridTrack,
  formatGridTracks,
  gridAt,
  gridCellFits,
  gridCellKey,
  gridKeysOutside,
  insertGridTrack,
  moveGridGuide,
  moveGridTrack,
  nearestLineIndex,
  nestGridCell,
  normalizeGrid,
  parseTrackSize,
  placeGridCell,
  placementBetween,
  placementRect,
  removeGridCells,
  removeGridTrack,
  renameGridCell,
  sameGrid,
  setGridAt,
  setGridCellProperties,
  setGridMainCount,
  setGridTrackSize,
  trackIndexAt,
  trackLines,
  uniqueGridKeys,
  unnestGridCell,
} from '../../grid/index.ts';
import { GridView } from '../GridView/index.ts';
import { type HistoryStep, useHistory } from './history.ts';

/** What is selected: cells, or the tracks of either axis, which the toolbar's edits then act on. */
type GridSelection = {
  readonly cells: readonly string[];
  readonly cols: readonly number[];
  readonly rows: readonly number[];
};

/**
 * A part of the editing the editor leaves out, for a host that does it itself or whose data cannot hold what it
 * makes: the sizes and number of `tracks`; which tracks the `cells` cover, and which cells there are; `nesting` a
 * grid in a cell; the `alignment` of what a cell holds; and the editor's own `history`.
 */
type GridEditorPart = 'tracks' | 'cells' | 'nesting' | 'alignment' | 'history';

/**
 * When the rulers are shown. Under `hover` a ruler is one handle, a round button the same for every track: that of
 * the track the pointer is over, with those of the selected tracks and of an open menu. A fitted grid then keeps no
 * space for the rulers, and a handle lies over what is around the grid: over it and after it, where a document has
 * room.
 */
type GridEditorRulers = 'always' | 'hover';

/** What an edit leaves: the grid, and the selection when the edit moves it. */
type GridChange = { grid: SizedGrid; selection?: GridSelection };

const GRID_FIELDS: readonly string[] = ['cols', 'rows', 'cells'];

/** Whether two values say the same: the same grid, and the same in whatever else the host keeps on the value. */
const sameValue = (a: Grid, b: Grid): boolean =>
  a === b ||
  (sameGrid(a, b) &&
    [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .filter((key) => !GRID_FIELDS.includes(key))
      .every((key) => Reflect.get(a, key) === Reflect.get(b, key)));

/** A step of the history: the whole grid, what was selected, and the grid in a cell that was being edited. */
type GridSnapshot = { grid: Grid; selection: GridSelection; path: GridPath };

type GridEdit = (grid: SizedGrid, selection: GridSelection) => GridChange;

/**
 * One drag of a guide or a cell. What it shows on the way is drawn and not written; letting go writes where it ended
 * as one edit, and a drag that is cancelled, overtaken by another, or whose grid was replaced under it writes nothing.
 */
type GridDrag = {
  /** The grid the drag took hold of: every move is worked out from it, never from the move before. */
  from: SizedGrid;
  preview: (grid: SizedGrid) => void;
  commit: () => void;
  cancel: () => void;
};

type GridEditorContextValue = {
  /** The grid as drawn: what a drag in progress shows, else what is written. */
  grid: SizedGrid;
  /** How far apart the lines are that a dragged guide is put on, in the grid's pixels. */
  step: number;
  /** How many of the grid's pixels a `rem` is. */
  rem: number;
  selection: GridSelection;
  onSelect: Dispatch<SetStateAction<GridSelection>>;
  /** Writes back what `edit` makes of the grid being edited as it stands when called. */
  onEdit: (edit: GridEdit, step?: HistoryStep) => void;
  /** Writes back what `edit` makes of the whole value, with whatever else the caller keeps on it. */
  onEditValue: (edit: (grid: Grid) => Grid, step?: HistoryStep) => void;
  dragging: boolean;
  onDrag: () => GridDrag;
  onDragCancel: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** The cells that lead to the grid being edited; none for the outermost. */
  path: GridPath;
  /** What each of those cells is called. */
  trail: readonly string[];
  /** Edits the grid in the cell `id` of the grid being edited, or with no id the grid around it. */
  onEnter: (id?: string) => void;
  /** Reports the space the grid may take, which is its size where none is given. */
  onMeasure: (size: GridSize) => void;
  /** Whether the editor offers a part of the editing. */
  offers: (part: GridEditorPart) => boolean;
  /** Whether the grid takes the size of what its cells hold. */
  fitted: boolean;
  /** Whether a track the editor adds comes with a cell across it. */
  fillTracks: boolean;
  /** When the rulers are shown. */
  rulers: GridEditorRulers;
  /** The lines of a fitted grid as they were drawn; none until then. */
  lines?: GridView.Lines;
  /** Reports the lines a fitted grid was drawn with. */
  onLines: (lines: GridView.Lines) => void;
};

/** A size in pixels. */
type GridSize = { width: number; height: number };

/** What a caller says a cell is, which the editor shows and never reads: a label where it has no name, and a role. */
type GridCellDescriber = (grid: SizedGrid, cell: GridCell) => { label?: string; role?: string };

const [GridEditorProvider, useGridEditorContext] = createContext<GridEditorContextValue>('GridEditor');

/**
 * What a cell's frame reads, none of which changes as the selection does: a frame is drawn again only where it is
 * selected or no longer is, so a grid of many cells is not drawn whole for each press.
 */
type GridFrameContextValue = Pick<
  GridEditorContextValue,
  'grid' | 'onSelect' | 'onEdit' | 'onDrag' | 'onEnter' | 'offers' | 'fitted'
>;

const [GridFrameProvider, useGridFrameContext] = createContext<GridFrameContextValue>('GridEditor');

const NO_SELECTION: GridSelection = { cells: [], cols: [], rows: [] };

/** The grid edited when none is given: three even columns of two rows. */
const DEFAULT_GRID: Grid = {
  cols: [1, 2, 3].map(() => ({ unit: 'fr', value: 1 })),
  rows: [1, 2].map(() => ({ unit: 'fr', value: 1 })),
  cells: [],
};

/** The size a grid is laid out at before the space it may take is known. */
const UNMEASURED: GridSize = { width: 1600, height: 900 };

const NO_PATH: GridPath = [];

const NO_PARTS: readonly GridEditorPart[] = [];

/** The same lines to within what a browser rounds a track to. */
const sameLines = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((line, index) => Math.abs(line - b[index]) < 0.01);

/** The sizes of an element's tracks along an axis as the browser laid them out. */
const drawnTracks = (list: string): number[] =>
  list
    .split(' ')
    .map((size) => parseFloat(size))
    .filter((size) => Number.isFinite(size));

const label = (key: string, count?: number): Theme.Label => [
  key,
  count === undefined ? { ns: translationKey } : { ns: translationKey, count },
];

/** Shift, Cmd or Ctrl held with a click, which then adds to the selection or takes from it. */
const isModified = (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): boolean =>
  event.shiftKey || event.metaKey || event.ctrlKey;

const toggle = <T,>(items: readonly T[], item: T): T[] =>
  items.includes(item) ? items.filter((other) => other !== item) : [...items, item];

const selectCell = (id: string): GridSelection => ({ cells: [id], cols: [], rows: [] });

const clamp = (value: number, least: number, most: number): number => Math.min(Math.max(value, least), most);

const percent = (value: number, total: number): string => `${(value / total) * 100}%`;

/** Where a pointer is on the page, in canvas pixels, and how many screen pixels one of those is. */
const pagePosition = (
  element: HTMLElement,
  grid: SizedGrid,
  event: { clientX: number; clientY: number },
): { x: number; y: number; scale: number } => {
  const rect = element.getBoundingClientRect();
  const scale = rect.width / grid.width || 1;
  return {
    x: (event.clientX - rect.left) / scale,
    y: (event.clientY - rect.top) / (rect.height / grid.height || 1),
    scale,
  };
};

//
// Root
//

type GridEditorRootProps = PropsWithChildren<{
  value?: Grid;
  defaultValue?: Grid;
  onChange?: (grid: Grid) => void;
  /**
   * The size the grid is designed at, in pixels: it is drawn at that shape, at whatever scale fits. With none the
   * grid takes the space the editor is given.
   */
  size?: GridSize;
  /** How many pixels a `rem` is at that size; the document's 16 where not said. */
  rem?: number;
  /** How far apart the lines are that a dragged guide is put on, in `rem`; `0` for none. */
  unit?: number;
  /** The parts of the editing to leave out; give the same array each time. */
  omit?: readonly GridEditorPart[];
  /**
   * The grid takes the size of what its cells hold, which `renderCell` draws: a track stated as `auto` is as wide as
   * its content, and `size` is not read. The cells are then live: a press goes to what a cell holds, never to its
   * frame, and the host selects a cell through `useGridEditor`.
   */
  fitted?: boolean;
  /** When the rulers are shown, which is always where not said. */
  rulers?: GridEditorRulers;
  /**
   * A track the editor adds (from the count menus or a ruler) comes with a cell across what of it no cell covers, so
   * a grid whose cells are its sections gains a section with each track.
   */
  fillTracks?: boolean;
}>;

/** The deepest grid `path` leads to that is still there, and the path to it. */
const scopeOf = (grid: SizedGrid, path: GridPath): { path: GridPath; scoped: SizedGrid } => {
  const scoped = gridAt(grid, path);
  return scoped ? { path, scoped } : scopeOf(grid, path.slice(0, -1));
};

/**
 * Edits a grid: the guides that divide it into tracks, the cells laid on those tracks, and the grid a cell holds in
 * turn, one grid at a time. The grid is the state, and every edit, a whole drag included, is written once and is one
 * step of a single history.
 */
const GridEditorRoot = ({
  children,
  value,
  defaultValue = DEFAULT_GRID,
  onChange,
  size,
  rem = REM_SIZE,
  unit = 1,
  omit = NO_PARTS,
  fitted = false,
  rulers = 'always',
  fillTracks = false,
}: GridEditorRootProps) => {
  // A value that is no grid, or whose cells overlap, is never drawn as given.
  const valid = useMemo(() => (value === undefined ? undefined : (normalizeGrid(value) ?? DEFAULT_GRID)), [value]);
  const [grid = DEFAULT_GRID, setGrid] = useControllableState({
    prop: valid,
    defaultProp: defaultValue,
    onChange,
  });
  const [selection, setSelection] = useState(NO_SELECTION);
  const [wanted, setPath] = useState(NO_PATH);
  const [draft, setDraft] = useState<SizedGrid>();
  const [measured, setMeasured] = useState<GridSize>();
  const [drawn, setDrawn] = useState<GridView.Lines>();
  const { canUndo, canRedo, record, undo, redo, clear } = useHistory<GridSnapshot>();
  const offers = useCallback((part: GridEditorPart) => !omit.includes(part), [omit]);
  const lines = fitted ? drawn : undefined;

  // The outermost grid at the size every line is worked out from: the one given, else the space there is; a fitted
  // grid is the size it was drawn at.
  const extent = fitted
    ? lines
      ? { width: lines.cols[lines.cols.length - 1] || 1, height: lines.rows[lines.rows.length - 1] || 1 }
      : UNMEASURED
    : (size ?? measured ?? UNMEASURED);
  const sized = useMemo<SizedGrid>(
    () => ({ cols: grid.cols, rows: grid.rows, cells: grid.cells, width: extent.width, height: extent.height, rem }),
    [grid, extent.width, extent.height, rem],
  );
  // A cell that an edit or an undo took away is no longer being edited: the grid around it is.
  const { path, scoped } = useMemo(() => scopeOf(sized, wanted), [sized, wanted]);

  // Edits read through a ref so two in one tick never build on a stale grid.
  const latest = useRef({ grid, sized, selection, path });
  useLayoutEffect(() => {
    latest.current = { grid, sized, selection, path };
  });

  // The drag in progress, by number: one that has been cancelled or overtaken no longer draws or writes.
  const drag = useRef<{ id: number; base?: Grid; shown?: SizedGrid }>({ id: 0 });
  const endDrag = useCallback(() => {
    drag.current = { id: drag.current.id + 1 };
    setDraft(undefined);
  }, []);

  // The grids written and not yet rendered back; any other arriving was set from outside. One that comes back from
  // a store is a copy of what was written, so it is known by what it says.
  const written = useRef<Grid[]>([]);
  useLayoutEffect(() => {
    const index = written.current.findIndex((other) => sameValue(other, grid));
    written.current = index < 0 ? [] : written.current.slice(index + 1);
    // Steps recorded against a grid that has since been replaced would write over the replacement.
    if (index < 0) {
      clear();
    }
    // A drag shows the grid it took hold of, which would hide the one that has replaced it.
    if (drag.current.base && !sameValue(drag.current.base, grid)) {
      endDrag();
    }
  }, [grid, clear, endDrag]);

  const write = useCallback(
    ({ grid, selection, path }: GridSnapshot) => {
      const current = latest.current;
      const sized = { ...current.sized, cols: grid.cols, rows: grid.rows, cells: grid.cells };
      latest.current = { grid, sized, selection, path };
      setSelection(selection);
      setPath(path);
      if (grid !== current.grid) {
        written.current.push(grid);
        setGrid(grid);
      }
    },
    [setGrid],
  );

  const handleEdit = useCallback(
    (edit: GridEdit, step?: HistoryStep) => {
      const current = latest.current;
      const { path, scoped } = scopeOf(current.sized, current.path);
      const change = edit(scoped, current.selection);
      if (change.grid === scoped) {
        write({ grid: current.grid, selection: change.selection ?? current.selection, path });
        return;
      }
      // A cell drawn in one grid is told apart from the cells of every other, which content is keyed by across them.
      const { grid: edited, renamed } = uniqueGridKeys(change.grid, gridKeysOutside(current.sized, path));
      const selected = change.selection ?? current.selection;
      const selection = { ...selected, cells: selected.cells.map((id) => renamed.get(id) ?? id) };
      const { cols, rows, cells } = setGridAt(current.sized, path, edited);
      record({ grid: current.grid, selection: current.selection, path: current.path }, step);
      write({ grid: { ...current.grid, cols, rows, cells }, selection, path });
    },
    [record, write],
  );

  const handleEditValue = useCallback(
    (edit: (grid: Grid) => Grid, step?: HistoryStep) => {
      const current = latest.current;
      const edited = edit(current.grid);
      const next = edited === current.grid ? edited : (normalizeGrid(edited) ?? current.grid);
      if (next !== current.grid) {
        record({ grid: current.grid, selection: current.selection, path: current.path }, step);
        write({ grid: next, selection: current.selection, path: current.path });
      }
    },
    [record, write],
  );

  const handleDrag = useCallback((): GridDrag => {
    endDrag();
    const { id } = drag.current;
    const current = latest.current;
    const from = scopeOf(current.sized, current.path).scoped;
    drag.current.base = current.grid;
    const live = () => drag.current.id === id;
    return {
      from,
      preview: (grid) => {
        if (live()) {
          drag.current.shown = grid === from ? undefined : grid;
          setDraft(drag.current.shown);
        }
      },
      commit: () => {
        if (!live()) {
          return;
        }
        const { shown, base } = drag.current;
        endDrag();
        // What was shown was worked out from the grid the drag took hold of, and would write over any other.
        if (shown && base && sameValue(base, latest.current.grid)) {
          handleEdit(() => ({ grid: shown }));
        }
      },
      cancel: () => {
        if (live()) {
          endDrag();
        }
      },
    };
  }, [endDrag, handleEdit]);

  const handleUndo = useCallback(() => {
    const { grid, selection, path } = latest.current;
    const snapshot = undo({ grid, selection, path });
    if (snapshot) {
      write(snapshot);
    }
  }, [undo, write]);

  const handleRedo = useCallback(() => {
    const { grid, selection, path } = latest.current;
    const snapshot = redo({ grid, selection, path });
    if (snapshot) {
      write(snapshot);
    }
  }, [redo, write]);

  const handleEnter = useCallback(
    (id?: string) => {
      endDrag();
      const current = latest.current;
      const next = id === undefined ? current.path.slice(0, -1) : [...current.path, id];
      if (gridAt(current.sized, next)) {
        // Leaving a grid selects the cell that holds it, so the way back in is at hand.
        const left = id === undefined ? current.path.slice(-1) : [];
        write({ grid: current.grid, selection: { ...NO_SELECTION, cells: left }, path: next });
      }
    },
    [endDrag, write],
  );

  const handleMeasure = useCallback(
    ({ width, height }: GridSize) =>
      setMeasured((measured) =>
        measured?.width === width && measured.height === height ? measured : { width, height },
      ),
    [],
  );

  const handleLines = useCallback(
    (lines: GridView.Lines) =>
      setDrawn((drawn) =>
        drawn && sameLines(drawn.cols, lines.cols) && sameLines(drawn.rows, lines.rows) ? drawn : lines,
      ),
    [],
  );

  const shown = draft ?? scoped;
  const trail = useMemo(
    () =>
      path.map((id, index) => {
        const cell = gridAt(sized, path.slice(0, index))?.cells.find((cell) => cell.id === id);
        return cell ? gridCellKey(cell) : id;
      }),
    [sized, path],
  );

  // A cell or a track that an edit took away is no longer selected.
  const active = useMemo<GridSelection>(
    () => ({
      cells: selection.cells.filter((id) => shown.cells.some((cell) => cell.id === id)),
      cols: selection.cols.filter((index) => index < shown.cols.length),
      rows: selection.rows.filter((index) => index < shown.rows.length),
    }),
    [shown, selection],
  );

  return (
    <GridEditorProvider
      grid={shown}
      step={unit * rem}
      rem={rem}
      selection={active}
      onSelect={setSelection}
      onEdit={handleEdit}
      onEditValue={handleEditValue}
      dragging={draft !== undefined}
      onDrag={handleDrag}
      onDragCancel={endDrag}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={handleUndo}
      onRedo={handleRedo}
      path={path}
      trail={trail}
      onEnter={handleEnter}
      onMeasure={handleMeasure}
      offers={offers}
      fitted={fitted}
      fillTracks={fillTracks}
      rulers={rulers}
      lines={lines}
      onLines={handleLines}
    >
      <GridFrameProvider
        grid={shown}
        onSelect={setSelection}
        onEdit={handleEdit}
        onDrag={handleDrag}
        onEnter={handleEnter}
        offers={offers}
        fitted={fitted}
      >
        {children}
      </GridFrameProvider>
    </GridEditorProvider>
  );
};

GridEditorRoot.displayName = 'GridEditor.Root';

//
// Toolbar
//

const MAIN_COUNTS = [1, 2, 3, 4, 5, 6] as const;

const ALIGNMENTS = ['start', 'center', 'end'] as const satisfies readonly GridCellAlign[];

const same: GridEditorMenuExtension = (menu) => menu;

/** The value every one of `cells` has for a property, or `undefined` where they differ or none is selected. */
const shared = <T,>(cells: readonly GridCell[], read: (cell: GridCell) => T): T | undefined => {
  const [first, ...rest] = cells.map(read);
  return rest.every((value) => value === first) ? first : undefined;
};

type GridEditorMenu = ReturnType<typeof MenuBuilder.make>;

/** Adds a caller's own actions to the toolbar; they edit through `useGridEditor`, as the editor's own do. */
type GridEditorMenuExtension = (menu: GridEditorMenu) => GridEditorMenu;

type GridEditorToolbarProps = Util.ThemedClassName<{
  /** Actions on the whole grid, after undo and redo. */
  gridActions?: GridEditorMenuExtension;
  /** Actions on the selected cells, after the editor's own. */
  cellActions?: GridEditorMenuExtension;
}>;

/** The edits that act on the grid being edited, on its selected tracks and on its selected cells. */
const GridEditorToolbar = ({ classNames, gridActions, cellActions }: GridEditorToolbarProps) => {
  const { grid, step, selection, onEdit, canUndo, canRedo, onUndo, onRedo, path, onEnter, offers, fillTracks } =
    useGridEditorContext('GridEditor.Toolbar');
  const canDistribute = selection.cols.length > 1 || selection.rows.length > 1;
  const cells = grid.cells.filter((cell) => selection.cells.includes(cell.id));
  const hasCell = cells.length > 0;
  const align = shared(cells, (cell) => cell.align ?? 'start');
  const justify = shared(cells, (cell) => cell.justify ?? 'start');
  const [only] = cells.length === 1 ? cells : [];
  const holder = only?.grid ? only.id : undefined;
  const leaf = only && !only.grid ? only.id : undefined;
  const nested = path.length > 0;

  const menu = useMenuBuilder(() => {
    const resize = (axis: GridAxis, count: number) =>
      onEdit((grid) => {
        const next = setGridMainCount(grid, axis, count);
        const before = grid[axis].filter((track) => track.role === undefined).length;
        // The tracks the count added are the main tracks after those there were.
        const added = fillTracks
          ? next[axis].flatMap((track, index) => (track.role === undefined ? [index] : [])).slice(before)
          : [];
        return {
          grid: added.reduce((filled, index) => fillGridTrack(filled, axis, index), next),
          selection: NO_SELECTION,
        };
      });
    const setCells = (properties: Parameters<typeof setGridCellProperties>[2]) =>
      onEdit((grid, { cells }) => ({ grid: setGridCellProperties(grid, cells, properties) }));
    const history = (menu: GridEditorMenu) =>
      menu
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
        );
    const tracks = (menu: GridEditorMenu) =>
      menu
        .separator('line')
        .group(
          'columns',
          {
            label: label('grid.columns.label'),
            icon: 'ph--columns--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            testId: 'grid-editor.columns',
          },
          (group) => {
            for (const count of MAIN_COUNTS) {
              group.action(
                `columns-${count}`,
                { label: label('grid.columns.item', count), testId: `grid-editor.columns.${count}` },
                () => resize('cols', count),
              );
            }
          },
        )
        .group(
          'rows',
          {
            label: label('grid.rows.label'),
            icon: 'ph--rows--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            testId: 'grid-editor.rows',
          },
          (group) => {
            for (const count of MAIN_COUNTS) {
              group.action(
                `rows-${count}`,
                { label: label('grid.rows.item', count), testId: `grid-editor.rows.${count}` },
                () => resize('rows', count),
              );
            }
          },
        )
        .separator('line')
        .action(
          'distribute',
          {
            label: label('grid.distribute.label'),
            icon: 'ph--equals--regular',
            disabled: !canDistribute,
            testId: 'grid-editor.distribute',
          },
          () =>
            onEdit((grid, { cols, rows }) => ({
              grid: distributeGridTracks(distributeGridTracks(grid, 'cols', cols, step), 'rows', rows, step),
            })),
        );
    const alignment = (menu: GridEditorMenu) =>
      menu
        .separator('line')
        .group(
          'align',
          {
            label: label('grid.align.label'),
            icon: 'ph--align-center-vertical-simple--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: !hasCell,
            testId: 'grid-editor.align',
          },
          (group) => {
            for (const value of ALIGNMENTS) {
              group.action(
                `align-${value}`,
                {
                  label: label(`grid.align.${value}.label`),
                  checked: align === value,
                  testId: `grid-editor.align.${value}`,
                },
                () => setCells({ align: value === 'start' ? undefined : value }),
              );
            }
          },
        )
        .group(
          'justify',
          {
            label: label('grid.justify.label'),
            icon: 'ph--align-center-horizontal-simple--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: !hasCell,
            testId: 'grid-editor.justify',
          },
          (group) => {
            for (const value of ALIGNMENTS) {
              group.action(
                `justify-${value}`,
                {
                  label: label(`grid.justify.${value}.label`),
                  checked: justify === value,
                  testId: `grid-editor.justify.${value}`,
                },
                () => setCells({ justify: value === 'start' ? undefined : value }),
              );
            }
          },
        );
    const cellEdits = (menu: GridEditorMenu) =>
      menu.separator('line').action(
        'remove-cell',
        {
          label: label('grid.remove-cell.label'),
          icon: 'ph--trash--regular',
          disabled: !hasCell,
          testId: 'grid-editor.remove-cell',
        },
        () => onEdit((grid, { cells }) => ({ grid: removeGridCells(grid, cells) })),
      );
    const nesting = (menu: GridEditorMenu) =>
      menu
        .separator('line')
        .action(
          'nest',
          {
            label: label('grid.nest.label'),
            icon: 'ph--grid-four--regular',
            disabled: leaf === undefined,
            testId: 'grid-editor.nest',
          },
          () => {
            if (leaf !== undefined) {
              onEdit((grid) => ({ grid: nestGridCell(grid, leaf), selection: NO_SELECTION }));
              onEnter(leaf);
            }
          },
        )
        .action(
          'unnest',
          {
            label: label('grid.unnest.label'),
            icon: 'ph--square--regular',
            disabled: holder === undefined,
            testId: 'grid-editor.unnest',
          },
          () => holder !== undefined && onEdit((grid) => ({ grid: unnestGridCell(grid, holder) })),
        )
        .action(
          'enter',
          {
            label: label('grid.enter.label'),
            icon: 'ph--arrow-bend-down-right--regular',
            disabled: holder === undefined,
            testId: 'grid-editor.enter',
          },
          () => onEnter(holder),
        )
        .action(
          'leave',
          {
            label: label('grid.leave.label'),
            icon: 'ph--arrow-bend-left-up--regular',
            disabled: !nested,
            testId: 'grid-editor.leave',
          },
          () => onEnter(),
        );
    // Each part the host leaves out takes its actions with it, in the order the others keep.
    const parts: readonly [GridEditorPart | undefined, GridEditorMenuExtension][] = [
      ['history', history],
      [undefined, gridActions ?? same],
      ['tracks', tracks],
      ['alignment', alignment],
      ['cells', cellEdits],
      ['nesting', nesting],
      [undefined, cellActions ?? same],
    ];
    return parts
      .filter(([part]) => part === undefined || offers(part))
      .reduce((menu, [, extend]) => extend(menu), MenuBuilder.make())
      .build();
  }, [
    step,
    gridActions,
    cellActions,
    canUndo,
    canRedo,
    canDistribute,
    hasCell,
    align,
    justify,
    holder,
    leaf,
    nested,
    onEdit,
    onUndo,
    onRedo,
    onEnter,
    offers,
    fillTracks,
  ]);

  return <ActionToolbar {...menu} alwaysActive data-testid='grid-editor.toolbar' classNames={classNames} />;
};

GridEditorToolbar.displayName = 'GridEditor.Toolbar';

//
// Track actions
//

/** An edit of whole tracks: a new one before or after them, a move a place either way, or their removal. */
type GridTrackActionKind = 'insert-before' | 'insert-after' | 'move-before' | 'move-after' | 'remove';

const TRACK_ACTION_ICONS: Record<GridAxis, Record<GridTrackActionKind, string>> = {
  cols: {
    'insert-before': 'ph--columns-plus-left--regular',
    'insert-after': 'ph--columns-plus-right--regular',
    'move-before': 'ph--arrow-left--regular',
    'move-after': 'ph--arrow-right--regular',
    'remove': 'ph--trash--regular',
  },
  rows: {
    'insert-before': 'ph--rows-plus-top--regular',
    'insert-after': 'ph--rows-plus-bottom--regular',
    'move-before': 'ph--arrow-up--regular',
    'move-after': 'ph--arrow-down--regular',
    'remove': 'ph--trash--regular',
  },
};

/**
 * The label and the icon of an edit of `count` tracks of an axis, so that every menu of tracks, the editor's own and
 * a host's, reads the same.
 */
const trackActionProperties = (
  axis: GridAxis,
  kind: GridTrackActionKind,
  count = 1,
): { label: Theme.Label; icon: string } => ({
  label: label(
    `grid.${axis === 'cols' ? 'column' : 'row'}.${kind}.label`,
    kind.startsWith('insert') ? undefined : count,
  ),
  icon: TRACK_ACTION_ICONS[axis][kind],
});

/**
 * The editor's own menu for a track: a new track before or after it, a move a place either way, and its removal,
 * each one edit of the grid being edited. A move that is not possible, at an end or where a cell would lie over
 * another, and the removal of the last track are offered disabled.
 */
const useTrackActions = (): GridTrackActions => {
  const { grid, fitted, fillTracks, onEdit } = useGridEditorContext('GridEditor.TrackActions');
  return useCallback<GridTrackActions>(
    (axis, index) => {
      // A fitted grid's tracks are as large as what they hold, and so is a new one.
      const track: GridTrack = { unit: fitted ? 'auto' : 'fr', value: 1 };
      const select = (at: number): GridSelection => ({ ...NO_SELECTION, [axis]: [at] });
      const action = (kind: GridTrackActionKind, disabled: boolean, edit: GridEdit) =>
        createMenuAction(kind, () => onEdit(edit), {
          ...trackActionProperties(axis, kind),
          disabled,
          testId: `grid-editor.track.${kind}`,
        });
      const movable = (to: number) => moveGridTrack(grid, axis, index, to) !== grid;
      const insert = (grid: SizedGrid, at: number) => {
        const next = insertGridTrack(grid, axis, at, track);
        return fillTracks ? fillGridTrack(next, axis, at) : next;
      };
      return [
        action('insert-before', false, (grid) => ({
          grid: insert(grid, index),
          selection: select(index),
        })),
        action('insert-after', false, (grid) => ({
          grid: insert(grid, index + 1),
          selection: select(index + 1),
        })),
        action('move-before', !movable(index - 1), (grid) => ({
          grid: moveGridTrack(grid, axis, index, index - 1),
          selection: select(index - 1),
        })),
        action('move-after', !movable(index + 1), (grid) => ({
          grid: moveGridTrack(grid, axis, index, index + 1),
          selection: select(index + 1),
        })),
        action('remove', grid[axis].length < 2, (grid) => ({
          grid: removeGridTrack(grid, axis, index),
          selection: NO_SELECTION,
        })),
      ];
    },
    [grid, fitted, fillTracks, onEdit],
  );
};

//
// Content
//

/** What a cell draws in place of its label; a way to show a grid with what would fill it. */
type GridCellRenderer = (cell: GridCell, state: { role?: string; selected: boolean }) => ReactNode;

/** What a host offers for one track: a press on its ruler selects the track and opens these as a menu. */
type GridTrackActions = (axis: GridAxis, index: number) => MenuAction[];

type GridEditorContentProps = {
  renderCell?: GridCellRenderer;
  /** What each cell is called where it has no name, and what it is for, in the caller's words. */
  describeCell?: GridCellDescriber;
  /** A menu for each track, opened from its ruler; give the same function each time. */
  trackActions?: GridTrackActions;
};

/** The space the rulers take beside the page and the line under it that says which grid is edited, in pixels. */
const RULER_SIZE = 24;

/**
 * Where a page with a size of its own sits in the editor's content, as padding: the content's `p-2` with the page's
 * `ms-6 my-6`. A view that shows the same page in turn with the editor pads by it, so the page does not move.
 */
const PAGE_INSET = 'ps-8 pe-2 py-8';

const ARROWS: Record<string, { col: number; row: number }> = {
  ArrowLeft: { col: -1, row: 0 },
  ArrowRight: { col: 1, row: 0 },
  ArrowUp: { col: 0, row: -1 },
  ArrowDown: { col: 0, row: 1 },
};

/** The cell whose frame a key was pressed on; none where the focus is anywhere else. */
const focusedCell = (target: EventTarget): string | undefined =>
  target instanceof HTMLElement && target.matches('[role="option"]') ? target.dataset.cell : undefined;

/**
 * The grid at its own ratio on the darker surround: a ruler along each axis to select tracks with, a guide on each
 * line between two tracks, and the cells. Dragging across empty tracks draws a cell over them; Space selects the
 * cell with the focus; the arrow keys move the selected cell a track at a time and Delete removes it, and with the
 * focus on a cell they act only where that cell is selected; Enter on a cell that holds a grid edits that grid;
 * Escape drops a drag in progress, then the selection, then goes back to the grid around.
 */
const GridEditorContent = Util.composable<HTMLDivElement, GridEditorContentProps>(
  ({ renderCell, describeCell, trackActions, ...props }, forwardedRef) => {
    const {
      dragging,
      selection,
      path,
      onSelect,
      onEdit,
      onDragCancel,
      onUndo,
      onRedo,
      onEnter,
      onMeasure,
      offers,
      fitted,
    } = useGridEditorContext('GridEditor.Content');
    const [element, setElement] = useState<HTMLDivElement | null>(null);
    const ref = useComposedRefs(forwardedRef, setElement);
    const selected = selection.cells.length + selection.cols.length + selection.rows.length > 0;

    // A grid with no size of its own is laid out at the space left beside the rulers; a fitted one sets its own.
    useEffect(() => {
      if (!element || fitted) {
        return;
      }
      const measure = () => {
        const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(element);
        const width = element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - RULER_SIZE;
        const height = element.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) - 2 * RULER_SIZE;
        if (width > 0 && height > 0) {
          onMeasure({ width, height });
        }
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }, [element, fitted, onMeasure]);

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const modifier = (event.metaKey || event.ctrlKey) && !event.altKey;
      const key = event.key.toLowerCase();
      if (modifier && (key === 'z' || key === 'y')) {
        // A host that keeps the history takes the key itself.
        if (!offers('history')) {
          return;
        }
        event.preventDefault();
        if (key === 'y' || event.shiftKey) {
          onRedo();
        } else {
          onUndo();
        }
        return;
      }
      if (key === 'escape') {
        if (dragging) {
          onDragCancel();
        } else if (selected) {
          onSelect(NO_SELECTION);
        } else if (path.length > 0) {
          onEnter();
        }
        return;
      }
      // With the cells left as given these keys are for what a cell holds.
      if (!offers('cells')) {
        return;
      }
      // A key pressed on a cell is for that cell, so one that is not selected leaves the selection alone.
      const focused = focusedCell(event.target);
      if (focused !== undefined && !selection.cells.includes(focused)) {
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        onEdit((grid, { cells }) => ({ grid: removeGridCells(grid, cells) }));
        return;
      }
      const move = ARROWS[event.key];
      if (move) {
        event.preventDefault();
        onEdit((grid, { cells }) => {
          const cell = grid.cells.find((cell) => cell.id === (focused ?? cells[cells.length - 1]));
          return {
            grid: cell
              ? placeGridCell(grid, cell.id, { ...cell, col: cell.col + move.col, row: cell.row + move.row })
              : grid,
          };
        });
      }
    };

    return (
      <div
        {...Util.composableProps(props, {
          // A size container, so the page can be fitted to the space at its own ratio; a fitted grid sets the size,
          // which is never squeezed to its container's: one wider than its host is scrolled by the host.
          classNames: fitted
            ? 'relative w-max'
            : // With the page's margins, kept in step with `PAGE_INSET`.
              'grid place-items-center size-full min-w-0 min-h-0 p-2 bg-deck-surface [container-type:size]',
        })}
        data-testid='grid-editor.content'
        onKeyDown={handleKeyDown}
        ref={ref}
      >
        <GridPage renderCell={renderCell} describeCell={describeCell} trackActions={trackActions} />
      </div>
    );
  },
);

GridEditorContent.displayName = 'GridEditor.Content';

/** How far the pointer travels before a press on the empty page is a drag that draws a cell, in screen pixels. */
const DRAW_THRESHOLD = 4;

type Draft = { placement: Placement; valid: boolean };

type Drawing = { origin: { col: number; row: number }; x: number; y: number; moved: boolean };

type GridPageProps = Pick<GridEditorContentProps, 'renderCell' | 'describeCell' | 'trackActions'>;

/** Which grid is edited, by the cells that lead to it; the grid of the page itself is not named. */
const GridPath = ({ classNames }: { classNames?: string }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { trail, offers } = useGridEditorContext('GridEditor.Path');
  // The line keeps its place while it is empty, so going into a cell's grid moves nothing.
  return offers('nesting') ? (
    <p
      data-testid='grid-editor.path'
      data-depth={trail.length}
      className={mx('h-6 content-center truncate text-xs text-fg-subtle', classNames)}
    >
      {trail.length > 0 && [t('grid.path.root.label'), ...trail].join(' / ')}
    </p>
  ) : null;
};

const GridPage = ({ trackActions, ...props }: GridPageProps) => {
  const { grid, fitted } = useGridEditorContext('GridEditor.Page');
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const ratio = grid.width / grid.height;
  if (fitted) {
    return <FittedPage {...props} trackActions={trackActions} />;
  }
  return (
    <div
      ref={setPage}
      className='group/grid-page relative ms-6 my-6'
      // As wide as the space allows, beside its rulers, without the ratio making it taller than the space.
      style={{ aspectRatio: ratio, width: `min(100cqw - 1.5rem, (100cqh - 3rem) * ${ratio})` }}
    >
      {/* The grid is drawn by the same view a grid is presented through, and the editor's parts lie over it. */}
      <GridView.Root grid={grid} classNames='dx-cover'>
        <TrackRuler axis='cols' page={page} actions={trackActions} />
        <TrackRuler axis='rows' page={page} actions={trackActions} />
        <GridSurface {...props} />
      </GridView.Root>
      <GridPath classNames='absolute top-full start-0' />
    </div>
  );
};

/**
 * A grid at the size of what its cells hold. The cells are drawn first, by the browser's own sizing of the tracks;
 * the lines it arrives at are then read back, and the editor's parts are laid over the cells on those lines.
 */
const FittedPage = ({ renderCell, describeCell, trackActions }: GridPageProps) => {
  const { grid, rem, selection, lines, onLines, offers, rulers } = useGridEditorContext('GridEditor.Page');
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  // The grid's size changes as its lines are read back, which leaves its tracks and cells as they were.
  const tracks = useMemo<Grid>(
    () => ({ cols: grid.cols, rows: grid.rows, cells: grid.cells }),
    [grid.cols, grid.rows, grid.cells],
  );

  // What a cell holds changes without the grid changing, so the lines are read after every draw.
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const measure = () => {
      const { gridTemplateColumns, gridTemplateRows } = getComputedStyle(element);
      const [cols, rows] = [drawnTracks(gridTemplateColumns), drawnTracks(gridTemplateRows)];
      if (cols.length === grid.cols.length && rows.length === grid.rows.length) {
        onLines({ cols: trackLines(cols), rows: trackLines(rows) });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });

  return (
    <div
      ref={setPage}
      className={mx(
        'group/grid-page w-max',
        // Rulers that come and go lie over what is around the grid, so that nothing moves as they do. The grid's
        // outer line is drawn a pixel outside it, and is cut off where it is flush with what scrolls.
        rulers === 'always' ? (offers('tracks') ? 'ps-6 pt-6' : 'ps-4 pt-4') : 'ps-px pt-px',
      )}
    >
      <div className='relative w-max'>
        <GridView.Root grid={tracks} rem={rem} classNames='w-max' data-testid='grid-editor.fitted' ref={setElement}>
          {grid.cells.map((cell) => (
            <FittedCell
              key={cell.id}
              cell={cell}
              role={describeCell?.(grid, cell).role}
              selected={selection.cells.includes(cell.id)}
              renderCell={renderCell}
            />
          ))}
        </GridView.Root>
        {lines && (
          // The view of a sized grid is placed in the flow, so what covers the cells is an element around it.
          <div className='dx-cover pointer-events-none'>
            <GridView.Root grid={grid} lines={lines} classNames='size-full'>
              <TrackRuler axis='cols' page={page} actions={trackActions} />
              <TrackRuler axis='rows' page={page} actions={trackActions} />
              <GridSurface describeCell={describeCell} />
            </GridView.Root>
          </div>
        )}
      </div>
      <GridPath />
    </div>
  );
};

type FittedCellProps = Pick<GridPageProps, 'renderCell'> & { cell: GridCell; role?: string; selected: boolean };

/** One cell of a fitted grid, drawn again only where what it shows changed. */
const FittedCell = memo(function FittedCell({ cell, role, selected, renderCell }: FittedCellProps) {
  return (
    <GridView.Cell
      placement={cell}
      align={cell.align}
      justify={cell.justify}
      classNames={cell.classNames}
      data-cell={cell.id}
    >
      {renderCell?.(cell, { role, selected })}
    </GridView.Cell>
  );
});

/** The page itself: what a pointer is measured against, and where a drag across empty tracks draws a cell. */
const GridSurface = ({ renderCell, describeCell }: GridPageProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { grid, selection, onSelect, onEdit, offers, rulers, fitted } = useGridEditorContext('GridEditor.Page');
  const { cols, rows } = GridView.useGridView('GridEditor.Page');
  const [canDraw, canSize] = [offers('cells') && !fitted, offers('tracks')];
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState<Draft>();
  const drawing = useRef<Drawing | undefined>(undefined);
  const [resizable] = selection.cells.length === 1 ? grid.cells.filter(({ id }) => id === selection.cells[0]) : [];

  const trackUnder = (event: { clientX: number; clientY: number }): { col: number; row: number } => {
    const { x, y } = element ? pagePosition(element, grid, event) : { x: 0, y: 0 };
    return { col: trackIndexAt(cols, x), row: trackIndexAt(rows, y) };
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Only a press on the page itself draws: a cell, a guide and a handle each take their own.
    if (event.button !== 0 || event.target !== event.currentTarget) {
      return;
    }
    if (!canDraw) {
      onSelect(NO_SELECTION);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = { origin: trackUnder(event), x: event.clientX, y: event.clientY, moved: false };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drawing.current;
    if (!active) {
      return;
    }
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < DRAW_THRESHOLD) {
      return;
    }
    active.moved = true;
    const placement = placementBetween(active.origin, trackUnder(event));
    setDraft({ placement, valid: gridCellFits(grid, placement) });
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const active = drawing.current;
    drawing.current = undefined;
    setDraft(undefined);
    if (!active) {
      return;
    }
    if (!active.moved) {
      onSelect(NO_SELECTION);
      return;
    }
    const placement = placementBetween(active.origin, trackUnder(event));
    onEdit((grid) => {
      const { grid: next, id } = addGridCell(grid, placement);
      return { grid: next, selection: id === undefined ? undefined : selectCell(id) };
    });
  };

  const handlePointerCancel = () => {
    drawing.current = undefined;
    setDraft(undefined);
  };

  return (
    <GridPageProvider element={element}>
      <div
        ref={setElement}
        role='listbox'
        aria-multiselectable
        aria-label={t('grid.cells.label')}
        data-testid='grid-editor.page'
        className={mx(
          'dx-cover',
          // Over live cells the page is only drawn on: a press is for what a cell holds.
          fitted ? 'pointer-events-none' : 'bg-base-surface touch-none',
          canDraw && 'cursor-crosshair',
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <GuideLines axis='cols' />
        <GuideLines axis='rows' />
        {rulers === 'always' && (
          // The rulers draw the page's edge over it and before it; this is the edge under it and after it.
          <div
            aria-hidden
            data-testid='grid-editor.edge'
            className='dx-cover z-[1] pointer-events-none border-e border-b border-separator'
          />
        )}
        {renderCell &&
          grid.cells.map((cell) => (
            <GridView.Cell
              key={cell.id}
              placement={cell}
              align={cell.align}
              justify={cell.justify}
              classNames={mx('pointer-events-none', cell.classNames)}
            >
              {renderCell(cell, {
                role: describeCell?.(grid, cell).role,
                selected: selection.cells.includes(cell.id),
              })}
            </GridView.Cell>
          ))}
        {grid.cells.map((cell) => (
          <CellFrame
            key={cell.id}
            cell={cell}
            labelled={!renderCell}
            described={describeCell?.(grid, cell)}
            selected={selection.cells.includes(cell.id)}
          />
        ))}
        <TrackBands axis='cols' />
        <TrackBands axis='rows' />
        {draft && (
          <div
            aria-hidden
            data-testid='grid-editor.draft'
            data-valid={draft.valid}
            className={mx(
              'absolute z-[3] pointer-events-none border border-dashed',
              draft.valid ? 'border-focus bg-focus/10' : 'border-error-border bg-error-surface/40',
            )}
            style={boxStyle(grid, placementRect(cols, rows, draft.placement))}
          />
        )}
        {canSize && <GuideHandles axis='cols' />}
        {canSize && <GuideHandles axis='rows' />}
        {canDraw && resizable && <CellHandles cell={resizable} />}
      </div>
    </GridPageProvider>
  );
};

type GridPageContextValue = {
  /** The page as drawn, which a pointer is measured against. */
  element: HTMLElement | null;
};

const [GridPageProvider, useGridPage] = createContext<GridPageContextValue>('GridEditor.Content');

/** A box on the page, drawn a border's width over the tracks before it so two boxes share the line between them. */
const boxStyle = (
  grid: SizedGrid,
  { left, top, width, height }: { left: number; top: number; width: number; height: number },
): CSSProperties => ({
  left: `calc(${percent(left, grid.width)} - 1px)`,
  top: `calc(${percent(top, grid.height)} - 1px)`,
  width: `calc(${percent(width, grid.width)} + 1px)`,
  height: `calc(${percent(height, grid.height)} + 1px)`,
});

type AxisProps = { axis: GridAxis };

/** The lines of an axis, and how long the axis is, in canvas pixels. */
const useAxis = (axis: GridAxis, consumer: string) => {
  const { grid, cols, rows } = GridView.useGridView(consumer);
  const horizontal = axis === 'cols';
  return { horizontal, lines: horizontal ? cols : rows, total: horizontal ? grid.width : grid.height };
};

type TrackRulerProps = AxisProps & {
  /** What the pointer is followed over: the grid and what lies beside it. */
  page: HTMLElement | null;
  actions?: GridTrackActions;
};

/**
 * What has the focus from the keyboard. A text field shows the focus for a press as it does for a key, so it says
 * nothing of the keyboard and is left out.
 */
const KEYED = ':focus-visible:not(input, textarea, [contenteditable])';

/** The size being typed for a track; `invalid` once it was entered and could not be had. */
type TrackSizing = { index: number; text: string; invalid?: boolean };

/**
 * The tracks of an axis along the page's edge: a press selects one, and with Shift, Cmd or Ctrl held adds another.
 * Where the host has `actions` for a track, the press also opens them as a menu. A right-click, the context-menu key
 * or Shift+F10 opens the track's menu in place of the app's: the host's, else the editor's own where it edits tracks
 * (see {@link useTrackActions}). Under `hover` only the handle of
 * the track under the pointer is drawn, with those of the selected tracks and of an open menu; while the keyboard
 * has the focus in the page every handle is drawn, so that Tab reaches each. A ruler that states its tracks' sizes
 * takes a new one for a track: a double click, or Enter, opens it to be typed.
 */
const TrackRuler = ({ axis, page, actions }: TrackRulerProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { grid, selection, onSelect, onEdit, offers, rulers, fitted } = useGridEditorContext('GridEditor.Ruler');
  const { horizontal, lines, total } = useAxis(axis, 'GridEditor.Ruler');
  const [group, setGroup] = useState<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<number>();
  const [keyed, setKeyed] = useState(false);
  const single = rulers === 'hover';
  // A ruler that states no size is only what selects a track, and is narrower; a handle states none.
  const labelled = offers('tracks') && !single;
  // A ruler with no space of its own goes after the grid: before it a document may have no room at all.
  const after = fitted && single;
  // A fitted grid's tracks are as large as what they hold, so there is no size to state.
  const sizable = labelled && !fitted;
  const [sizing, setSizing] = useState<TrackSizing>();
  // Giving the keyboard back to the track takes it from the input, which must not then enter what a key dismissed.
  const settled = useRef(false);
  // A host's menu for a track is also its context menu; without one, the editor's own where it edits tracks.
  const ownActions = useTrackActions();
  const contextActions = actions ?? (offers('tracks') ? ownActions : undefined);
  // The track whose context menu is open, and the button it is anchored at.
  const [context, setContext] = useState<number>();
  const anchor = useRef<HTMLElement | null>(null);

  const openContext = (index: number, button: HTMLElement) => {
    anchor.current = button;
    onSelect((selection) =>
      selection[axis].includes(index) && selection.cells.length === 0
        ? selection
        : { ...NO_SELECTION, [axis]: [index] },
    );
    setContext(index);
  };

  const closeContext = () => {
    setContext(undefined);
    // A menu opened at no trigger gives the focus back to none, so the track it was opened from takes it, unless
    // what closed the menu put the focus somewhere else.
    const button = anchor.current;
    const active = button?.ownerDocument.activeElement;
    if (button?.isConnected && (!active || active === button.ownerDocument.body || active.closest('[role="menu"]'))) {
      button.focus();
    }
  };

  const openSize = (index: number) => {
    settled.current = false;
    onSelect({ ...NO_SELECTION, [axis]: [index] });
    setSizing({ index, text: formatGridTracks([grid[axis][index]]) });
  };

  /** Ends the typing, and gives the keyboard back to the track when a key ended it. */
  const closeSize = (refocus: boolean) => {
    if (refocus && sizing) {
      settled.current = true;
      group?.querySelector<HTMLElement>(`[data-index="${sizing.index}"]`)?.focus();
    }
    setSizing(undefined);
  };

  /** Writes the size typed; whether it could be had. */
  const enterSize = (): boolean => {
    const track = sizing && grid[axis][sizing.index];
    const size = track && parseTrackSize(sizing.text, track.unit === 'auto' ? 'fr' : track.unit);
    if (!sizing || !track || !size) {
      return false;
    }
    if (size.unit === track.unit && size.value === track.value) {
      return true;
    }
    const { index } = sizing;
    if (setGridTrackSize(grid, axis, index, size) === grid) {
      return false;
    }
    onEdit((grid) => ({ grid: setGridTrackSize(grid, axis, index, size) }));
    return true;
  };

  useEffect(() => {
    if (!single || !page || !group) {
      return;
    }
    const move = (event: { clientX: number; clientY: number }) => {
      // The ruler is as long as the grid, so the pointer's share of it is its share of the grid.
      const { left, top, width, height } = group.getBoundingClientRect();
      const share = horizontal ? (event.clientX - left) / width : (event.clientY - top) / height;
      setHovered(share >= 0 && share < 1 ? trackIndexAt(lines, share * total) : undefined);
    };
    const leave = () => setHovered(undefined);
    const focus = (event: FocusEvent) => setKeyed(event.target instanceof Element && event.target.matches(KEYED));
    const blur = (event: FocusEvent) => {
      // The focus on its way from one part of the page to another is still the keyboard's.
      if (!(event.relatedTarget instanceof Node && page.contains(event.relatedTarget))) {
        setKeyed(false);
      }
    };
    // A press on what already has the focus moves no focus, so it is the press that ends the keyboard's turn.
    const press = () => setKeyed(false);
    page.addEventListener('pointermove', move);
    page.addEventListener('pointerleave', leave);
    page.addEventListener('pointerdown', press);
    page.addEventListener('focusin', focus);
    page.addEventListener('focusout', blur);
    return () => {
      page.removeEventListener('pointermove', move);
      page.removeEventListener('pointerleave', leave);
      page.removeEventListener('pointerdown', press);
      page.removeEventListener('focusin', focus);
      page.removeEventListener('focusout', blur);
    };
  }, [single, page, group, horizontal, lines, total]);

  return (
    <div
      ref={setGroup}
      role='group'
      aria-label={t(horizontal ? 'grid.ruler-columns.label' : 'grid.ruler-rows.label')}
      data-testid={`grid-editor.ruler.${axis}`}
      className={mx(
        // A ruler of one handle takes no press where no handle is, so what it lies over is still pressed through it.
        'absolute',
        single ? 'pointer-events-none' : 'pointer-events-auto',
        horizontal ? 'inset-x-0 bottom-full' : after ? 'inset-y-0 left-full' : 'inset-y-0 right-full',
        horizontal ? (labelled || single ? 'h-6' : 'h-4') : labelled || single ? 'w-6' : 'w-4',
      )}
    >
      {grid[axis].map((track, index) => {
        const [from, size] = [percent(lines[index], total), percent(lines[index + 1] - lines[index], total)];
        const button = (
          <button
            type='button'
            aria-label={t(horizontal ? 'grid.track-columns.label' : 'grid.track-rows.label', { index: index + 1 })}
            aria-pressed={selection[axis].includes(index)}
            data-testid={`grid-editor.track.${axis}`}
            data-index={index}
            data-role={track.role ?? 'main'}
            className={mx(
              'absolute grid place-items-center',
              horizontal ? 'inset-y-0 -ms-px' : 'inset-x-0 -mt-px',
              single
                ? [
                    // As long as its track and flush with the grid, though only the round button in it is drawn:
                    // a pointer that leaves the grid for the button is then never off the grid on its way.
                    'group/handle pointer-events-auto',
                    // At the start of its column, where the text it is over starts, however wide the column is.
                    horizontal && 'justify-items-start',
                    // The keyboard reaches only a handle that is drawn, so while it has the focus they all are.
                    index !== hovered &&
                      index !== context &&
                      !keyed &&
                      'invisible aria-pressed:visible aria-expanded:visible',
                  ]
                : [
                    'overflow-hidden border border-separator text-xs text-fg-subtle',
                    'hover:bg-hover-surface aria-pressed:z-[1] aria-pressed:border-focus aria-pressed:text-fg',
                  ],
            )}
            style={
              horizontal ? { left: from, width: `calc(${size} + 1px)` } : { top: from, height: `calc(${size} + 1px)` }
            }
            onClick={(event) =>
              onSelect((selection) =>
                isModified(event)
                  ? { ...selection, cells: [], [axis]: toggle(selection[axis], index) }
                  : { ...NO_SELECTION, [axis]: [index] },
              )
            }
            onDoubleClick={sizable ? () => openSize(index) : undefined}
            onContextMenu={(event) => {
              // The app's own menu is for what a page holds, and has nothing to do with a track.
              event.preventDefault();
              if (contextActions) {
                openContext(index, event.currentTarget);
              }
            }}
            onKeyDown={(event) => {
              // Not every platform turns these keys into a right-click, so they open the menu themselves.
              if (contextActions && (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) {
                event.preventDefault();
                openContext(index, event.currentTarget);
              } else if (sizable && event.key === 'Enter') {
                // Enter would otherwise press the button, which selects the track and no more.
                event.preventDefault();
                openSize(index);
              }
            }}
          >
            {single ? (
              <span
                data-testid='grid-editor.handle'
                className={mx(
                  // Alone over what is around the grid, a handle needs a ground of its own to be read on.
                  'grid size-5 place-items-center rounded-full border border-separator bg-group-surface text-fg',
                  'group-hover/handle:bg-hover-surface group-aria-pressed/handle:border-focus',
                )}
              >
                <Icon.Icon icon='ph--dots-three--regular' size='sm' />
              </span>
            ) : (
              labelled && (
                <span className={mx('whitespace-nowrap', !horizontal && '[writing-mode:vertical-rl] rotate-180')}>
                  {formatGridTracks([track])}
                </span>
              )
            )}
          </button>
        );
        return actions ? (
          // Built on the first press: a ruler has a menu for every track, and each menu is a state machine.
          <ActionMenu
            key={index}
            deferUntilOpen
            // The button is as long as its track, and the menu opens at the round handle drawn in it.
            getAnchorRect={
              single
                ? () =>
                    group?.querySelector(`[data-index="${index}"]`)?.firstElementChild?.getBoundingClientRect() ?? null
                : undefined
            }
            actions={() => actions(axis, index)}
          >
            {button}
          </ActionMenu>
        ) : (
          <Fragment key={index}>{button}</Fragment>
        );
      })}
      {contextActions && context !== undefined && context < grid[axis].length && (
        <ActionMenu
          open
          onOpenChange={(open) => !open && closeContext()}
          virtualRef={anchor}
          actions={() => contextActions(axis, context)}
        />
      )}
      {sizing && sizing.index < grid[axis].length && (
        <Input.Root
          autoFocus
          aria-label={t('grid.track-size.label')}
          aria-invalid={sizing.invalid ? true : undefined}
          data-testid='grid-editor.track-size'
          classNames={mx(
            // Wider than a narrow track, so it lies over its neighbours, in the middle of its own.
            'absolute z-20 w-20 text-center pointer-events-auto aria-invalid:text-error-text',
            horizontal ? 'top-0 -translate-x-1/2' : 'start-0 -translate-y-1/2',
          )}
          style={{
            [horizontal ? 'left' : 'top']: percent((lines[sizing.index] + lines[sizing.index + 1]) / 2, total),
          }}
          value={sizing.text}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setSizing({ index: sizing.index, text: event.target.value })}
          onBlur={() => {
            if (!settled.current) {
              enterSize();
              closeSize(false);
            }
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            // Typing a size is not a key for the page: Delete would remove a cell and the arrows move one.
            event.stopPropagation();
            if (event.key === 'Enter') {
              if (enterSize()) {
                closeSize(true);
              } else {
                setSizing({ ...sizing, invalid: true });
              }
            } else if (event.key === 'Escape') {
              closeSize(true);
            }
          }}
        />
      )}
    </div>
  );
};

/** Each selected track of an axis, shown across the page. */
const TrackBands = ({ axis }: AxisProps) => {
  const { selection } = useGridEditorContext('GridEditor.Bands');
  const { horizontal, lines, total } = useAxis(axis, 'GridEditor.Bands');
  return selection[axis].map((index) => {
    const [from, size] = [percent(lines[index], total), percent(lines[index + 1] - lines[index], total)];
    return (
      <div
        key={index}
        aria-hidden
        className={mx('absolute z-[3] pointer-events-none bg-focus/10', horizontal ? 'inset-y-0' : 'inset-x-0')}
        style={horizontal ? { left: from, width: size } : { top: from, height: size }}
      />
    );
  });
};

/** The line of each guide, under the cells, so a track no cell covers still shows where it ends. */
const GuideLines = ({ axis }: AxisProps) => {
  const { horizontal, lines, total } = useAxis(axis, 'GridEditor.Guides');
  return lines
    .slice(1, -1)
    .map((line, index) => (
      <div
        key={index}
        aria-hidden
        className={mx(
          'absolute pointer-events-none border-dashed border-separator',
          horizontal ? 'inset-y-0 border-s' : 'inset-x-0 border-t',
        )}
        style={
          horizontal ? { left: `calc(${percent(line, total)} - 1px)` } : { top: `calc(${percent(line, total)} - 1px)` }
        }
      />
    ));
};

type GuideDrag = {
  index: number;
  /** How far from the guide's line the pointer took hold of it, in canvas pixels. */
  offset: number;
  drag: GridDrag;
};

/** How many lines of the grid a guide moves for an arrow key held with Shift. */
const KEY_STRIDE = 10;

const round = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places;

/**
 * A handle on each guide of an axis, the whole length of the page. Dragging one moves the line between the two tracks
 * it divides; near the middle of them, the middle of the page or the mirror of another guide it takes that line,
 * and anywhere else the nearest line of the grid. With focus on it the arrow keys move it a line of the grid.
 */
const GuideHandles = ({ axis }: AxisProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { grid, step, rem, onEdit, onDrag } = useGridEditorContext('GridEditor.Guides');
  const page = useGridPage('GridEditor.Guides');
  const { horizontal, lines, total } = useAxis(axis, 'GridEditor.Guides');
  const active = useRef<GuideDrag | undefined>(undefined);

  const locate = (event: { clientX: number; clientY: number }): { at: number; scale: number } | undefined => {
    if (!page.element) {
      return undefined;
    }
    const { x, y, scale } = pagePosition(page.element, grid, event);
    return { at: horizontal ? x : y, scale };
  };

  const handlePointerDown = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    const pointer = locate(event);
    if (!pointer || event.button !== 0) {
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = { index, offset: lines[index + 1] - pointer.at, drag: onDrag() };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = active.current;
    const pointer = locate(event);
    if (!current || !pointer) {
      return;
    }
    const { drag, index, offset } = current;
    drag.preview(
      moveGridGuide(drag.from, axis, index, pointer.at + offset, { snapDistance: SNAP_DISTANCE / pointer.scale, step }),
    );
  };

  const handlePointerUp = () => {
    active.current?.drag.commit();
    active.current = undefined;
  };

  const handlePointerCancel = () => {
    active.current?.drag.cancel();
    active.current = undefined;
  };

  const handleKeyDown = (index: number) => (event: KeyboardEvent<HTMLDivElement>) => {
    const move = ARROWS[event.key];
    const direction = move ? (horizontal ? move.col : move.row) : 0;
    if (direction === 0) {
      return;
    }
    // The arrow keys otherwise move the selected cell.
    event.preventDefault();
    event.stopPropagation();
    const stride = (step > 0 ? step : rem) * (event.shiftKey ? KEY_STRIDE : 1);
    onEdit(
      (grid) => ({ grid: moveGridGuide(grid, axis, index, lines[index + 1] + direction * stride, { step }) }),
      // A run of presses on one guide is one step to undo.
      { key: `guide-key:${axis}:${index}`, within: 1_000 },
    );
  };

  return lines
    .slice(1, -1)
    .map((line, index) => (
      <div
        key={index}
        role='separator'
        tabIndex={0}
        aria-orientation={horizontal ? 'vertical' : 'horizontal'}
        aria-label={t(horizontal ? 'grid.guide-columns.label' : 'grid.guide-rows.label')}
        aria-valuenow={round(line / rem, 2)}
        aria-valuemin={round(lines[index] / rem, 2)}
        aria-valuemax={round(lines[lines.length - 1] / rem, 2)}
        aria-valuetext={`${round(line / rem, 2)}rem`}
        data-testid={`grid-editor.guide.${axis}`}
        data-index={index}
        className={mx(
          'absolute z-10 rounded-full bg-accent-bg opacity-0 outline-none touch-none select-none',
          'hover:opacity-60 focus-visible:opacity-100 active:opacity-100',
          horizontal
            ? 'inset-y-0 w-2 -translate-x-1/2 cursor-col-resize'
            : 'inset-x-0 h-2 -translate-y-1/2 cursor-row-resize',
        )}
        style={
          horizontal
            ? { left: `calc(${percent(line, total)} - 0.5px)` }
            : { top: `calc(${percent(line, total)} - 0.5px)` }
        }
        onPointerDown={handlePointerDown(index)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onKeyDown={handleKeyDown(index)}
      />
    ));
};

type CellDrag = {
  /** The track the pointer took hold of the cell in, and where the cell then stood. */
  grab: { col: number; row: number };
  origin: Placement;
  drag: GridDrag;
};

const samePlacement = (a: Placement, b: Placement): boolean =>
  a.col === b.col && a.row === b.row && a.colSpan === b.colSpan && a.rowSpan === b.rowSpan;

/** Shows the cell `id` at `placement` for a drag: back where the drag found it, or there if it may stand there. */
const previewPlacement = (drag: GridDrag, id: string, origin: Placement, placement: Placement) => {
  const next = placeGridCell(drag.from, id, placement);
  // A placement the cell may not take leaves it where the drag last put it.
  if (next !== drag.from || samePlacement(origin, placement)) {
    drag.preview(next);
  }
};

/** The grid a cell holds, drawn small in the cell: its own cells and theirs, by the view every grid is drawn by. */
const NestedGrid = ({ grid }: { grid: SizedGrid }) => (
  <GridView.Root grid={grid} classNames='size-full pointer-events-none' data-testid='grid-editor.nested'>
    {grid.cells.map((cell) => {
      const inner = cell.grid && gridAt(grid, [cell.id]);
      return (
        <GridView.Cell
          key={cell.id}
          placement={cell}
          classNames='items-center justify-center overflow-hidden border border-dashed border-separator'
        >
          {inner ? <NestedGrid grid={inner} /> : <span className='text-xs text-fg-subtle'>{gridCellKey(cell)}</span>}
        </GridView.Cell>
      );
    })}
  </GridView.Root>
);

type CellFrameProps = {
  cell: GridCell;
  labelled: boolean;
  described?: ReturnType<GridCellDescriber>;
  selected: boolean;
};

/** A describer gives a new description each time it is asked, so two are the same where they say the same. */
const sameFrame = (a: CellFrameProps, b: CellFrameProps): boolean =>
  a.cell === b.cell &&
  a.labelled === b.labelled &&
  a.selected === b.selected &&
  a.described?.label === b.described?.label &&
  a.described?.role === b.described?.role;

/**
 * A cell's frame over its tracks: what is pressed to select it and dragged to move it a whole track at a time, onto
 * tracks no other cell covers; with the focus on it, Space selects it. It names the cell; a double click, or Enter,
 * renames it, or where the cell holds a grid, edits that grid.
 */
const CellFrame = memo(function CellFrame({ cell, labelled, described, selected: isSelected }: CellFrameProps) {
  const { t } = Hooks.useTranslation(translationKey);
  const { grid, onSelect, onEdit, onDrag, onEnter, offers, fitted } = useGridFrameContext('GridEditor.Cell');
  const movable = offers('cells') && !fitted;
  const { element } = useGridPage('GridEditor.Cell');
  const { cols, rows } = GridView.useGridView('GridEditor.Cell');
  const active = useRef<CellDrag | undefined>(undefined);
  const [naming, setNaming] = useState<string>();
  const { col, row, colSpan, rowSpan } = cell;
  const name = cell.name ?? described?.label ?? cell.id;
  const nested = useMemo(() => (cell.grid ? gridAt(grid, [cell.id]) : undefined), [grid, cell]);
  const open = () => {
    if (nested) {
      if (offers('nesting')) {
        onEnter(cell.id);
      }
    } else if (movable) {
      setNaming(cell.name ?? '');
    }
  };

  const trackUnder = (event: { clientX: number; clientY: number }): { col: number; row: number } | undefined => {
    if (!element) {
      return undefined;
    }
    const { x, y } = pagePosition(element, grid, event);
    return { col: trackIndexAt(cols, x), row: trackIndexAt(rows, y) };
  };

  /** Selects the cell alone, or with Shift, Cmd or Ctrl held adds it to the selection or takes it from it. */
  const select = (modified: boolean) =>
    onSelect((selection) =>
      modified
        ? { cells: toggle(selection.cells, cell.id), cols: [], rows: [] }
        : selection.cells.length === 1 && selection.cells[0] === cell.id
          ? selection
          : selectCell(cell.id),
    );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const grab = trackUnder(event);
    if (!grab || event.button !== 0 || naming !== undefined) {
      return;
    }
    select(isModified(event));
    if (isModified(event) || !movable) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = { grab, origin: { col, row, colSpan, rowSpan }, drag: onDrag() };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = active.current;
    const at = trackUnder(event);
    if (!current || !at) {
      return;
    }
    const { grab, origin, drag } = current;
    previewPlacement(drag, cell.id, origin, {
      ...origin,
      col: clamp(origin.col + at.col - grab.col, 0, grid.cols.length - origin.colSpan),
      row: clamp(origin.row + at.row - grab.row, 0, grid.rows.length - origin.rowSpan),
    });
  };

  const handlePointerUp = () => {
    active.current?.drag.commit();
    active.current = undefined;
  };

  const handlePointerCancel = () => {
    active.current?.drag.cancel();
    active.current = undefined;
  };

  const rename = (text: string) => {
    setNaming(undefined);
    onEdit((grid) => ({ grid: renameGridCell(grid, cell.id, text) }));
  };

  return (
    <div
      role='option'
      // Over a live cell the frame is no stop of its own: what the cell holds takes the focus.
      tabIndex={fitted ? -1 : 0}
      aria-selected={isSelected}
      aria-label={name}
      data-testid='grid-editor.cell'
      data-cell={cell.id}
      data-region={gridCellKey(cell)}
      data-role={described?.role}
      data-nested={nested ? true : undefined}
      data-placement={`${col} ${row} ${colSpan} ${rowSpan}`}
      className={mx(
        'absolute z-[1] grid place-items-center overflow-hidden border',
        // Around what is read, as in a document, the lines are fainter than around what is laid out.
        fitted ? 'border-separator-subtle' : 'border-separator',
        labelled && !fitted && 'bg-group-surface',
        'dx-focus-ring touch-none select-none',
        movable && 'cursor-grab active:cursor-grabbing',
        // Over a live cell the frame only shows the selection.
        fitted && 'pointer-events-none',
        'aria-selected:z-[2] aria-selected:border-focus',
      )}
      style={boxStyle(grid, placementRect(cols, rows, cell))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onDoubleClick={open}
      onKeyDown={(event) => {
        if (naming !== undefined) {
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          open();
        } else if (event.key === ' ') {
          // Space would otherwise scroll what the editor is in.
          event.preventDefault();
          select(isModified(event));
        }
      }}
    >
      {naming !== undefined ? (
        <Input.Root
          autoFocus
          aria-label={t('grid.cell-name.label')}
          placeholder={t('grid.cell-name.placeholder')}
          data-testid='grid-editor.cell-name'
          classNames='w-32'
          value={naming}
          onChange={(event) => setNaming(event.target.value)}
          onBlur={() => rename(naming)}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            // Typing a name is not a key for the page: Delete would remove the cell and the arrows move it.
            event.stopPropagation();
            if (event.key === 'Enter') {
              rename(naming);
            } else if (event.key === 'Escape') {
              setNaming(undefined);
            }
          }}
        />
      ) : nested ? (
        <NestedGrid grid={nested} />
      ) : (
        labelled && !fitted && <span className='text-sm text-fg-subtle'>{name}</span>
      )}
    </div>
  );
}, sameFrame);

/** The edges a handle moves: `-1` the cell's first line on an axis, `1` its last, `0` neither. */
type HandleEdge = -1 | 0 | 1;

const EDGES = [-1, 0, 1] as const;

const HANDLE_CURSORS: Record<string, string> = {
  '-1:-1': 'cursor-nwse-resize',
  '1:1': 'cursor-nwse-resize',
  '1:-1': 'cursor-nesw-resize',
  '-1:1': 'cursor-nesw-resize',
  '0:-1': 'cursor-ns-resize',
  '0:1': 'cursor-ns-resize',
  '-1:0': 'cursor-ew-resize',
  '1:0': 'cursor-ew-resize',
};

type CellResize = { horizontal: HandleEdge; vertical: HandleEdge; origin: Placement; drag: GridDrag };

/**
 * A handle on each edge and corner of the one selected cell. Dragging one takes the edge to the guide nearest the
 * pointer, never over another cell. Drawn over the guides' own handles, which run along the same lines.
 */
const CellHandles = ({ cell }: { cell: GridCell }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { grid, onDrag } = useGridEditorContext('GridEditor.CellHandles');
  const { element } = useGridPage('GridEditor.CellHandles');
  const { cols, rows } = GridView.useGridView('GridEditor.CellHandles');
  const active = useRef<CellResize | undefined>(undefined);
  const rect = placementRect(cols, rows, cell);
  const { col, row, colSpan, rowSpan } = cell;

  const handlePointerDown = (horizontal: HandleEdge, vertical: HandleEdge) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = { horizontal, vertical, origin: { col, row, colSpan, rowSpan }, drag: onDrag() };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = active.current;
    if (!current || !element) {
      return;
    }
    const { x, y } = pagePosition(element, grid, event);
    const { origin, drag } = current;
    const [line, cross] = [nearestLineIndex(cols, x), nearestLineIndex(rows, y)];
    // An edge stops a track short of the one across from it, so the cell keeps at least one.
    const [right, bottom] = [origin.col + origin.colSpan, origin.row + origin.rowSpan];
    const left = current.horizontal < 0 ? Math.min(line, right - 1) : origin.col;
    const top = current.vertical < 0 ? Math.min(cross, bottom - 1) : origin.row;
    previewPlacement(drag, cell.id, origin, {
      col: left,
      row: top,
      colSpan: (current.horizontal > 0 ? Math.max(line, left + 1) : right) - left,
      rowSpan: (current.vertical > 0 ? Math.max(cross, top + 1) : bottom) - top,
    });
  };

  const handlePointerUp = () => {
    active.current?.drag.commit();
    active.current = undefined;
  };

  const handlePointerCancel = () => {
    active.current?.drag.cancel();
    active.current = undefined;
  };

  return EDGES.flatMap((vertical) =>
    EDGES.flatMap((horizontal) =>
      horizontal === 0 && vertical === 0
        ? []
        : [
            <div
              key={`${horizontal}:${vertical}`}
              role='separator'
              aria-label={t('grid.resize-cell.label')}
              data-testid='grid-editor.cell-handle'
              data-edge={`${horizontal}:${vertical}`}
              className={mx(
                'absolute z-20 size-2.5 -translate-x-1/2 -translate-y-1/2 border border-focus bg-base-surface touch-none',
                HANDLE_CURSORS[`${horizontal}:${vertical}`],
              )}
              style={{
                left: `calc(${percent(rect.left + (rect.width * (horizontal + 1)) / 2, grid.width)} - 0.5px)`,
                top: `calc(${percent(rect.top + (rect.height * (vertical + 1)) / 2, grid.height)} - 0.5px)`,
              }}
              onPointerDown={handlePointerDown(horizontal, vertical)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={handlePointerCancel}
            />,
          ],
    ),
  );
};

export {
  GridEditorContent as Content,
  NO_SELECTION,
  PAGE_INSET,
  GridEditorRoot as Root,
  GridEditorToolbar as Toolbar,
  trackActionProperties,
  useGridEditorContext as useGridEditor,
};

export type {
  GridCellDescriber as CellDescriber,
  GridCellRenderer as CellRenderer,
  GridChange as Change,
  GridEditorContentProps as ContentProps,
  GridEdit as Edit,
  GridEditorMenu as Menu,
  GridEditorMenuExtension as MenuExtension,
  GridEditorPart as Part,
  GridEditorRootProps as RootProps,
  GridEditorRulers as Rulers,
  GridSelection as Selection,
  GridSize as Size,
  GridEditorToolbarProps as ToolbarProps,
  GridTrackActionKind as TrackActionKind,
  GridTrackActions as TrackActions,
};
