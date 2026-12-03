//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
  type PropsWithChildren,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext, useControllableState } from '@dxos/react-hooks';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { type CellRole, type GridAxis, type GridPlacement } from '../../markdown/index.ts';
import { type HistoryStep, useHistory } from './history.ts';
import { REM_SIZE, SNAP_DISTANCE, nearestLineIndex, placementBetween, placementRect, trackIndexAt } from './layout.ts';
import {
  type Template,
  type TemplateCell,
  addTemplateCell,
  cellFits,
  distributeTemplateTracks,
  formatTemplateTracks,
  makeTemplate,
  moveGuide,
  placeTemplateCell,
  removeTemplateCells,
  setMainCount,
  templateCellRole,
  templateLines,
} from './template.ts';

/** What is selected: cells, or the tracks of either axis, which the toolbar's edits then act on. */
type TemplateSelection = {
  readonly cells: readonly string[];
  readonly cols: readonly number[];
  readonly rows: readonly number[];
};

/** What an edit leaves: the template, and the selection when the edit moves it. */
type TemplateChange = { template: Template; selection?: TemplateSelection };

type TemplateSnapshot = { template: Template; selection: TemplateSelection };

type TemplateEdit = (template: Template, selection: TemplateSelection) => TemplateChange;

type TemplateEditorContextValue = {
  template: Template;
  /** How far apart the lines are that a dragged guide is put on, in canvas pixels. */
  grid: number;
  selection: TemplateSelection;
  onSelect: Dispatch<SetStateAction<TemplateSelection>>;
  /** Writes back what `edit` makes of the template as it stands when called. */
  onEdit: (edit: TemplateEdit, step?: HistoryStep) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

const [TemplateEditorProvider, useTemplateEditorContext] = createContext<TemplateEditorContextValue>('TemplateEditor');

type TemplatePageContextValue = {
  /** The page as drawn, which a pointer is measured against. */
  element: HTMLElement | null;
  /** The lines of each axis in canvas pixels. */
  cols: readonly number[];
  rows: readonly number[];
};

const [TemplatePageProvider, useTemplatePage] = createContext<TemplatePageContextValue>('TemplateEditor.Content');

const NO_SELECTION: TemplateSelection = { cells: [], cols: [], rows: [] };

const DEFAULT_TEMPLATE = makeTemplate();

const label = (key: string, count?: number): Theme.Label => [
  key,
  count === undefined ? { ns: translationKey } : { ns: translationKey, count },
];

/** Shift, Cmd or Ctrl held with a click, which then adds to the selection or takes from it. */
const isModified = (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): boolean =>
  event.shiftKey || event.metaKey || event.ctrlKey;

const toggle = <T,>(items: readonly T[], item: T): T[] =>
  items.includes(item) ? items.filter((other) => other !== item) : [...items, item];

const selectCell = (id: string): TemplateSelection => ({ cells: [id], cols: [], rows: [] });

const clamp = (value: number, least: number, most: number): number => Math.min(Math.max(value, least), most);

const percent = (value: number, total: number): string => `${(value / total) * 100}%`;

/** Where a pointer is on the page, in canvas pixels, and how many screen pixels one of those is. */
const pagePosition = (
  element: HTMLElement,
  template: Template,
  event: { clientX: number; clientY: number },
): { x: number; y: number; scale: number } => {
  const rect = element.getBoundingClientRect();
  const scale = rect.width / template.width || 1;
  return {
    x: (event.clientX - rect.left) / scale,
    y: (event.clientY - rect.top) / (rect.height / template.height || 1),
    scale,
  };
};

//
// Root
//

type TemplateEditorRootProps = PropsWithChildren<{
  value?: Template;
  defaultValue?: Template;
  onChange?: (template: Template) => void;
  /** How far apart the lines are that a dragged guide is put on, in `rem`; `0` for no grid. */
  gridSize?: number;
}>;

/**
 * Edits a page template: the guides that divide the page into tracks, and the cells laid on those tracks. The
 * template is the state, and every edit, a whole drag included, is one step of a single history.
 */
const TemplateEditorRoot = ({
  children,
  value,
  defaultValue = DEFAULT_TEMPLATE,
  onChange,
  gridSize = 1,
}: TemplateEditorRootProps) => {
  const [template = DEFAULT_TEMPLATE, setTemplate] = useControllableState({
    prop: value,
    defaultProp: defaultValue,
    onChange,
  });
  const [selection, setSelection] = useState(NO_SELECTION);
  const { canUndo, canRedo, record, undo, redo, clear } = useHistory<TemplateSnapshot>();

  // Edits read through a ref so a drag, which writes many times between renders, never builds on a stale template.
  const latest = useRef<TemplateSnapshot>({ template, selection });
  useLayoutEffect(() => {
    latest.current = { template, selection };
  });

  // The templates written and not yet rendered back; any other arriving was set from outside.
  const written = useRef<Template[]>([]);
  useLayoutEffect(() => {
    const index = written.current.indexOf(template);
    written.current = index < 0 ? [] : written.current.slice(index + 1);
    // Steps recorded against a template that has since been replaced would write over the replacement.
    if (index < 0) {
      clear();
    }
  }, [template, clear]);

  const write = useCallback(
    ({ template, selection }: TemplateSnapshot) => {
      const current = latest.current;
      latest.current = { template, selection };
      setSelection(selection);
      if (template !== current.template) {
        written.current.push(template);
        setTemplate(template);
      }
    },
    [setTemplate],
  );

  const handleEdit = useCallback(
    (edit: TemplateEdit, step?: HistoryStep) => {
      const current = latest.current;
      const { template, selection = current.selection } = edit(current.template, current.selection);
      if (template !== current.template) {
        record(current, step);
      }
      write({ template, selection });
    },
    [record, write],
  );

  const handleUndo = useCallback(() => {
    const snapshot = undo(latest.current);
    if (snapshot) {
      write(snapshot);
    }
  }, [undo, write]);

  const handleRedo = useCallback(() => {
    const snapshot = redo(latest.current);
    if (snapshot) {
      write(snapshot);
    }
  }, [redo, write]);

  // A cell or a track that an edit took away is no longer selected.
  const active = useMemo<TemplateSelection>(
    () => ({
      cells: selection.cells.filter((id) => template.cells.some((cell) => cell.id === id)),
      cols: selection.cols.filter((index) => index < template.cols.length),
      rows: selection.rows.filter((index) => index < template.rows.length),
    }),
    [template, selection],
  );

  return (
    <TemplateEditorProvider
      template={template}
      grid={gridSize * REM_SIZE}
      selection={active}
      onSelect={setSelection}
      onEdit={handleEdit}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={handleUndo}
      onRedo={handleRedo}
    >
      {children}
    </TemplateEditorProvider>
  );
};

TemplateEditorRoot.displayName = 'TemplateEditor.Root';

//
// Toolbar
//

const MAIN_COUNTS = [1, 2, 3, 4, 5, 6] as const;

type TemplateEditorToolbarProps = Util.ThemedClassName<{}>;

/** The edits that act on the main grid, on the selected tracks and on the selected cells. */
const TemplateEditorToolbar = ({ classNames }: TemplateEditorToolbarProps) => {
  const { grid, selection, onEdit, canUndo, canRedo, onUndo, onRedo } =
    useTemplateEditorContext('TemplateEditor.Toolbar');
  const canDistribute = selection.cols.length > 1 || selection.rows.length > 1;
  const hasCell = selection.cells.length > 0;

  const menu = useMenuBuilder(() => {
    const resize = (axis: GridAxis, count: number) =>
      onEdit((template) => ({ template: setMainCount(template, axis, count), selection: NO_SELECTION }));
    return MenuBuilder.make()
      .action(
        'undo',
        {
          label: label('template.undo.label'),
          icon: 'ph--arrow-counter-clockwise--regular',
          keyBinding: { macos: 'meta+z', windows: 'ctrl+z', linux: 'ctrl+z' },
          disabled: !canUndo,
          testId: 'template-editor.undo',
        },
        onUndo,
      )
      .action(
        'redo',
        {
          label: label('template.redo.label'),
          icon: 'ph--arrow-clockwise--regular',
          keyBinding: { macos: 'shift+meta+z', windows: 'shift+ctrl+z', linux: 'shift+ctrl+z' },
          disabled: !canRedo,
          testId: 'template-editor.redo',
        },
        onRedo,
      )
      .separator('line')
      .group(
        'columns',
        {
          label: label('template.columns.label'),
          icon: 'ph--columns--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          testId: 'template-editor.columns',
        },
        (group) => {
          for (const count of MAIN_COUNTS) {
            group.action(
              `columns-${count}`,
              { label: label('template.columns.item', count), testId: `template-editor.columns.${count}` },
              () => resize('cols', count),
            );
          }
        },
      )
      .group(
        'rows',
        {
          label: label('template.rows.label'),
          icon: 'ph--rows--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          testId: 'template-editor.rows',
        },
        (group) => {
          for (const count of MAIN_COUNTS) {
            group.action(
              `rows-${count}`,
              { label: label('template.rows.item', count), testId: `template-editor.rows.${count}` },
              () => resize('rows', count),
            );
          }
        },
      )
      .separator('line')
      .action(
        'distribute',
        {
          label: label('template.distribute.label'),
          icon: 'ph--equals--regular',
          disabled: !canDistribute,
          testId: 'template-editor.distribute',
        },
        () =>
          onEdit((template, { cols, rows }) => ({
            template: distributeTemplateTracks(
              distributeTemplateTracks(template, 'cols', cols, grid),
              'rows',
              rows,
              grid,
            ),
          })),
      )
      .separator('line')
      .action(
        'remove-cell',
        {
          label: label('template.remove-cell.label'),
          icon: 'ph--trash--regular',
          disabled: !hasCell,
          testId: 'template-editor.remove-cell',
        },
        () => onEdit((template, { cells }) => ({ template: removeTemplateCells(template, cells) })),
      )
      .build();
  }, [grid, canUndo, canRedo, canDistribute, hasCell, onEdit, onUndo, onRedo]);

  return <ActionToolbar {...menu} alwaysActive data-testid='template-editor.toolbar' classNames={classNames} />;
};

TemplateEditorToolbar.displayName = 'TemplateEditor.Toolbar';

//
// Content
//

/** What a cell draws in place of its label; the seam a slide's editors fill a template's regions through. */
type TemplateCellRenderer = (cell: TemplateCell, state: { role: CellRole; selected: boolean }) => ReactNode;

type TemplateEditorContentProps = {
  renderCell?: TemplateCellRenderer;
};

const ARROWS: Record<string, { col: number; row: number }> = {
  ArrowLeft: { col: -1, row: 0 },
  ArrowRight: { col: 1, row: 0 },
  ArrowUp: { col: 0, row: -1 },
  ArrowDown: { col: 0, row: 1 },
};

/**
 * The page at its own ratio on the darker surround: a ruler along each axis to select tracks with, a guide on each
 * line between two tracks, and the cells. Dragging across empty tracks draws a cell over them; the arrow keys move
 * the selected cell a track at a time and Delete removes it.
 */
const TemplateEditorContent = Util.composable<HTMLDivElement, TemplateEditorContentProps>(
  ({ renderCell, ...props }, forwardedRef) => {
    const { onSelect, onEdit, onUndo, onRedo } = useTemplateEditorContext('TemplateEditor.Content');

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const modifier = (event.metaKey || event.ctrlKey) && !event.altKey;
      const key = event.key.toLowerCase();
      if (modifier && (key === 'z' || key === 'y')) {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) {
          onRedo();
        } else {
          onUndo();
        }
        return;
      }
      if (key === 'escape') {
        onSelect(NO_SELECTION);
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        onEdit((template, { cells }) => ({ template: removeTemplateCells(template, cells) }));
        return;
      }
      const move = ARROWS[event.key];
      if (move) {
        event.preventDefault();
        onEdit((template, { cells }) => {
          const cell = template.cells.find((cell) => cell.id === cells[cells.length - 1]);
          return {
            template: cell
              ? placeTemplateCell(template, cell.id, { ...cell, col: cell.col + move.col, row: cell.row + move.row })
              : template,
          };
        });
      }
    };

    return (
      <div
        {...Util.composableProps(props, {
          // A size container, so the page can be fitted to the space at its own ratio.
          classNames: 'grid place-items-center size-full min-w-0 min-h-0 p-2 bg-deck-surface [container-type:size]',
        })}
        data-testid='template-editor.content'
        onKeyDown={handleKeyDown}
        ref={forwardedRef}
      >
        <TemplatePage renderCell={renderCell} />
      </div>
    );
  },
);

TemplateEditorContent.displayName = 'TemplateEditor.Content';

/** How far the pointer travels before a press on the empty page is a drag that draws a cell, in screen pixels. */
const DRAW_THRESHOLD = 4;

type Draft = { placement: GridPlacement; valid: boolean };

type Drawing = { origin: { col: number; row: number }; x: number; y: number; moved: boolean };

const TemplatePage = ({ renderCell }: { renderCell?: TemplateCellRenderer }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, selection, onSelect, onEdit } = useTemplateEditorContext('TemplateEditor.Page');
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const cols = useMemo(() => templateLines(template, 'cols'), [template]);
  const rows = useMemo(() => templateLines(template, 'rows'), [template]);
  const [draft, setDraft] = useState<Draft>();
  const drawing = useRef<Drawing | undefined>(undefined);
  const ratio = template.width / template.height;
  const [resizable] = selection.cells.length === 1 ? template.cells.filter(({ id }) => id === selection.cells[0]) : [];

  const trackUnder = (event: { clientX: number; clientY: number }): { col: number; row: number } => {
    const { x, y } = element ? pagePosition(element, template, event) : { x: 0, y: 0 };
    return { col: trackIndexAt(cols, x), row: trackIndexAt(rows, y) };
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Only a press on the page itself draws: a cell, a guide and a handle each take their own.
    if (event.button !== 0 || event.target !== event.currentTarget) {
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
    setDraft({ placement, valid: cellFits(template, placement) });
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
    onEdit((template) => {
      const { template: next, id } = addTemplateCell(template, placement);
      return { template: next, selection: id === undefined ? undefined : selectCell(id) };
    });
  };

  const handlePointerCancel = () => {
    drawing.current = undefined;
    setDraft(undefined);
  };

  return (
    <TemplatePageProvider element={element} cols={cols} rows={rows}>
      <div
        className='relative ms-6 mt-6'
        // As wide as the space allows, beside its rulers, without the ratio making it taller than the space.
        style={{ aspectRatio: ratio, width: `min(100cqw - 1.5rem, (100cqh - 1.5rem) * ${ratio})` }}
      >
        <TrackRuler axis='cols' />
        <TrackRuler axis='rows' />
        <div
          ref={setElement}
          role='listbox'
          aria-multiselectable
          aria-label={t('template.cells.label')}
          data-testid='template-editor.page'
          className='dx-cover bg-base-surface touch-none cursor-crosshair'
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          <GuideLines axis='cols' />
          <GuideLines axis='rows' />
          {template.cells.map((cell) => (
            <CellView key={cell.id} cell={cell} renderCell={renderCell} />
          ))}
          <TrackBands axis='cols' />
          <TrackBands axis='rows' />
          {draft && (
            <div
              aria-hidden
              data-testid='template-editor.draft'
              data-valid={draft.valid}
              className={mx(
                'absolute z-[3] pointer-events-none border border-dashed',
                draft.valid ? 'border-focus bg-focus/10' : 'border-error-border bg-error-surface/40',
              )}
              style={boxStyle(template, placementRect(cols, rows, draft.placement))}
            />
          )}
          <GuideHandles axis='cols' />
          <GuideHandles axis='rows' />
          {resizable && <CellHandles cell={resizable} />}
        </div>
      </div>
    </TemplatePageProvider>
  );
};

/** A box on the page, drawn a border's width over the tracks before it so two boxes share the line between them. */
const boxStyle = (
  template: Template,
  { left, top, width, height }: { left: number; top: number; width: number; height: number },
): CSSProperties => ({
  left: `calc(${percent(left, template.width)} - 1px)`,
  top: `calc(${percent(top, template.height)} - 1px)`,
  width: `calc(${percent(width, template.width)} + 1px)`,
  height: `calc(${percent(height, template.height)} + 1px)`,
});

type AxisProps = { axis: GridAxis };

/** The tracks of an axis along the page's edge: a press selects one, and with Shift, Cmd or Ctrl held adds another. */
const TrackRuler = ({ axis }: AxisProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, selection, onSelect } = useTemplateEditorContext('TemplateEditor.Ruler');
  const page = useTemplatePage('TemplateEditor.Ruler');
  const horizontal = axis === 'cols';
  const lines = horizontal ? page.cols : page.rows;
  const total = horizontal ? template.width : template.height;

  return (
    <div
      role='group'
      aria-label={t(horizontal ? 'template.ruler-columns.label' : 'template.ruler-rows.label')}
      className={mx('absolute', horizontal ? 'inset-x-0 bottom-full h-6' : 'inset-y-0 right-full w-6')}
    >
      {template[axis].map((track, index) => {
        const [from, size] = [percent(lines[index], total), percent(lines[index + 1] - lines[index], total)];
        return (
          <button
            key={index}
            type='button'
            aria-pressed={selection[axis].includes(index)}
            data-testid={`template-editor.track.${axis}`}
            data-index={index}
            data-role={track.role ?? 'main'}
            className={mx(
              'absolute grid place-items-center overflow-hidden border border-separator text-xs text-fg-subtle',
              'hover:bg-hover-surface aria-pressed:z-[1] aria-pressed:border-focus aria-pressed:text-fg',
              horizontal ? 'inset-y-0 -ms-px' : 'inset-x-0 -mt-px',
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
          >
            <span className={mx('whitespace-nowrap', !horizontal && '[writing-mode:vertical-rl] rotate-180')}>
              {formatTemplateTracks([track])}
            </span>
          </button>
        );
      })}
    </div>
  );
};

/** Each selected track of an axis, shown across the page. */
const TrackBands = ({ axis }: AxisProps) => {
  const { template, selection } = useTemplateEditorContext('TemplateEditor.Bands');
  const page = useTemplatePage('TemplateEditor.Bands');
  const horizontal = axis === 'cols';
  const lines = horizontal ? page.cols : page.rows;
  const total = horizontal ? template.width : template.height;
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
  const { template } = useTemplateEditorContext('TemplateEditor.Guides');
  const page = useTemplatePage('TemplateEditor.Guides');
  const horizontal = axis === 'cols';
  const lines = horizontal ? page.cols : page.rows;
  const total = horizontal ? template.width : template.height;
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
  /** The template the drag took hold of: every move starts from it, so units follow where the guide ends up. */
  from: Template;
  step: HistoryStep;
};

/**
 * A handle on each guide of an axis, the whole length of the page. Dragging one moves the line between the two tracks
 * it divides; near the middle of them, the middle of the page or the mirror of another guide it takes that line,
 * and anywhere else the nearest line of the grid.
 */
const GuideHandles = ({ axis }: AxisProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, grid, onEdit } = useTemplateEditorContext('TemplateEditor.Guides');
  const page = useTemplatePage('TemplateEditor.Guides');
  const horizontal = axis === 'cols';
  const lines = horizontal ? page.cols : page.rows;
  const total = horizontal ? template.width : template.height;
  const drag = useRef<GuideDrag | undefined>(undefined);
  const drags = useRef(0);

  const locate = (event: { clientX: number; clientY: number }): { at: number; scale: number } | undefined => {
    if (!page.element) {
      return undefined;
    }
    const { x, y, scale } = pagePosition(page.element, template, event);
    return { at: horizontal ? x : y, scale };
  };

  const handlePointerDown = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    const pointer = locate(event);
    if (!pointer || event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      index,
      offset: lines[index + 1] - pointer.at,
      from: template,
      // Every move of one drag is the same step, so undo puts the guide back where the drag found it.
      step: { key: `guide:${axis}:${index}:${++drags.current}` },
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    const pointer = locate(event);
    if (!active || !pointer) {
      return;
    }
    const position = pointer.at + active.offset;
    onEdit(
      () => ({
        template: moveGuide(active.from, axis, active.index, position, {
          snapDistance: SNAP_DISTANCE / pointer.scale,
          grid,
        }),
      }),
      active.step,
    );
  };

  const handlePointerUp = () => {
    drag.current = undefined;
  };

  return lines
    .slice(1, -1)
    .map((line, index) => (
      <div
        key={index}
        role='separator'
        aria-orientation={horizontal ? 'vertical' : 'horizontal'}
        aria-label={t(horizontal ? 'template.guide-columns.label' : 'template.guide-rows.label')}
        data-testid={`template-editor.guide.${axis}`}
        data-index={index}
        className={mx(
          'absolute z-10 rounded-full bg-accent-bg opacity-0 hover:opacity-60 active:opacity-100 touch-none',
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
        onPointerCancel={handlePointerUp}
      />
    ));
};

const ROLE_LABELS: Record<CellRole, string> = {
  body: 'template.role.body.label',
  header: 'template.role.header.label',
  footer: 'template.role.footer.label',
};

type CellDrag = {
  /** The track the pointer took hold of the cell in, and where the cell then stood. */
  grab: { col: number; row: number };
  origin: GridPlacement;
  step: HistoryStep;
};

type CellViewProps = { cell: TemplateCell; renderCell?: TemplateCellRenderer };

/**
 * A cell over its tracks. It holds a label and nothing to edit; dragging it moves it a whole track at a time, onto
 * tracks no other cell covers.
 */
const CellView = ({ cell, renderCell }: CellViewProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, selection, onSelect, onEdit } = useTemplateEditorContext('TemplateEditor.Cell');
  const { element, cols, rows } = useTemplatePage('TemplateEditor.Cell');
  const drag = useRef<CellDrag | undefined>(undefined);
  const drags = useRef(0);
  const isSelected = selection.cells.includes(cell.id);
  const role = templateCellRole(template, cell);
  const { col, row, colSpan, rowSpan } = cell;

  const trackUnder = (event: { clientX: number; clientY: number }): { col: number; row: number } | undefined => {
    if (!element) {
      return undefined;
    }
    const { x, y } = pagePosition(element, template, event);
    return { col: trackIndexAt(cols, x), row: trackIndexAt(rows, y) };
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const grab = trackUnder(event);
    if (!grab || event.button !== 0) {
      return;
    }
    if (isModified(event)) {
      onSelect((selection) => ({ cells: toggle(selection.cells, cell.id), cols: [], rows: [] }));
      return;
    }
    onSelect((selection) =>
      selection.cells.length === 1 && selection.cells[0] === cell.id ? selection : selectCell(cell.id),
    );
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      grab,
      origin: { col, row, colSpan, rowSpan },
      step: { key: `move:${cell.id}:${++drags.current}` },
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    const at = trackUnder(event);
    if (!active || !at) {
      return;
    }
    const { grab, origin } = active;
    const placement: GridPlacement = {
      ...origin,
      col: clamp(origin.col + at.col - grab.col, 0, template.cols.length - origin.colSpan),
      row: clamp(origin.row + at.row - grab.row, 0, template.rows.length - origin.rowSpan),
    };
    onEdit((template) => ({ template: placeTemplateCell(template, cell.id, placement) }), active.step);
  };

  const handlePointerUp = () => {
    drag.current = undefined;
  };

  return (
    <div
      role='option'
      tabIndex={0}
      aria-selected={isSelected}
      aria-label={cell.name ?? t(ROLE_LABELS[role])}
      data-testid='template-editor.cell'
      data-cell={cell.id}
      data-role={role}
      data-placement={`${col} ${row} ${colSpan} ${rowSpan}`}
      className={mx(
        'absolute z-[1] grid place-items-center overflow-hidden border border-separator bg-group-surface',
        'outline-none cursor-grab active:cursor-grabbing touch-none select-none',
        'aria-selected:z-[2] aria-selected:border-focus',
      )}
      style={boxStyle(template, placementRect(cols, rows, cell))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {renderCell?.(cell, { role, selected: isSelected }) ?? (
        <span className='text-sm text-fg-subtle'>{cell.name ?? t(ROLE_LABELS[role])}</span>
      )}
    </div>
  );
};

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

type CellResize = { horizontal: HandleEdge; vertical: HandleEdge; origin: GridPlacement; step: HistoryStep };

/**
 * A handle on each edge and corner of the one selected cell. Dragging one takes the edge to the guide nearest the
 * pointer, never over another cell. Drawn over the guides' own handles, which run along the same lines.
 */
const CellHandles = ({ cell }: { cell: TemplateCell }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, onEdit } = useTemplateEditorContext('TemplateEditor.CellHandles');
  const { element, cols, rows } = useTemplatePage('TemplateEditor.CellHandles');
  const resize = useRef<CellResize | undefined>(undefined);
  const drags = useRef(0);
  const rect = placementRect(cols, rows, cell);
  const { col, row, colSpan, rowSpan } = cell;

  const handlePointerDown = (horizontal: HandleEdge, vertical: HandleEdge) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resize.current = {
      horizontal,
      vertical,
      origin: { col, row, colSpan, rowSpan },
      step: { key: `resize:${cell.id}:${++drags.current}` },
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = resize.current;
    if (!active || !element) {
      return;
    }
    const { x, y } = pagePosition(element, template, event);
    const { origin } = active;
    const [line, cross] = [nearestLineIndex(cols, x), nearestLineIndex(rows, y)];
    // An edge stops a track short of the one across from it, so the cell keeps at least one.
    const [right, bottom] = [origin.col + origin.colSpan, origin.row + origin.rowSpan];
    const left = active.horizontal < 0 ? Math.min(line, right - 1) : origin.col;
    const top = active.vertical < 0 ? Math.min(cross, bottom - 1) : origin.row;
    const placement: GridPlacement = {
      col: left,
      row: top,
      colSpan: (active.horizontal > 0 ? Math.max(line, left + 1) : right) - left,
      rowSpan: (active.vertical > 0 ? Math.max(cross, top + 1) : bottom) - top,
    };
    onEdit((template) => ({ template: placeTemplateCell(template, cell.id, placement) }), active.step);
  };

  const handlePointerUp = () => {
    resize.current = undefined;
  };

  return EDGES.flatMap((vertical) =>
    EDGES.flatMap((horizontal) =>
      horizontal === 0 && vertical === 0
        ? []
        : [
            <div
              key={`${horizontal}:${vertical}`}
              role='separator'
              aria-label={t('template.resize-cell.label')}
              data-testid='template-editor.cell-handle'
              data-edge={`${horizontal}:${vertical}`}
              className={mx(
                'absolute z-20 size-2.5 -translate-x-1/2 -translate-y-1/2 border border-focus bg-base-surface touch-none',
                HANDLE_CURSORS[`${horizontal}:${vertical}`],
              )}
              style={{
                left: `calc(${percent(rect.left + (rect.width * (horizontal + 1)) / 2, template.width)} - 0.5px)`,
                top: `calc(${percent(rect.top + (rect.height * (vertical + 1)) / 2, template.height)} - 0.5px)`,
              }}
              onPointerDown={handlePointerDown(horizontal, vertical)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />,
          ],
    ),
  );
};

export { TemplateEditorContent as Content, TemplateEditorRoot as Root, TemplateEditorToolbar as Toolbar };

export type {
  TemplateCellRenderer as CellRenderer,
  TemplateEditorContentProps as ContentProps,
  TemplateEditorRootProps as RootProps,
  TemplateSelection as Selection,
  TemplateEditorToolbarProps as ToolbarProps,
};
