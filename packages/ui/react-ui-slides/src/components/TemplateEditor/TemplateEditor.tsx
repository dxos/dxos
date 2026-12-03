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
import * as Input from '@dxos/react-ui/Input';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  DEFAULT_TEMPLATE_EDGES,
  type Placement,
  REM_SIZE,
  SNAP_DISTANCE,
  type Template,
  type TemplateAxis,
  type TemplateCell,
  type TemplateCellAlign,
  type TemplateCellRole,
  type TemplateEdge,
  addTemplateCell,
  cellFits,
  distributeTemplateTracks,
  formatTemplateTracks,
  hasTemplateEdge,
  makeTemplate,
  moveGuide,
  nearestLineIndex,
  normalizeTemplate,
  placementBetween,
  placementRect,
  placeTemplateCell,
  removeTemplateCells,
  renameTemplateCell,
  setMainCount,
  setTemplateCellProperties,
  setTemplateEdge,
  setTemplateSize,
  templateCellKey,
  templateCellRole,
  trackIndexAt,
} from '../../template/index.ts';
import { TemplateView } from '../TemplateView/index.ts';
import { type HistoryStep, useHistory } from './history.ts';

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

/**
 * One drag of a guide or a cell. What it shows on the way is drawn and not written; letting go writes where it ended
 * as one edit, and a drag that is cancelled or overtaken by another writes nothing.
 */
type TemplateDrag = {
  /** The template the drag took hold of: every move is worked out from it, never from the move before. */
  from: Template;
  preview: (template: Template) => void;
  commit: () => void;
  cancel: () => void;
};

type TemplateEditorContextValue = {
  /** The template as drawn: what a drag in progress shows, else what is written. */
  template: Template;
  /** How far apart the lines are that a dragged guide is put on, in canvas pixels. */
  grid: number;
  selection: TemplateSelection;
  onSelect: Dispatch<SetStateAction<TemplateSelection>>;
  /** Writes back what `edit` makes of the template as it stands when called. */
  onEdit: (edit: TemplateEdit, step?: HistoryStep) => void;
  dragging: boolean;
  onDrag: () => TemplateDrag;
  onDragCancel: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

const [TemplateEditorProvider, useTemplateEditorContext] = createContext<TemplateEditorContextValue>('TemplateEditor');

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
 * template is the state, and every edit, a whole drag included, is written once and is one step of a single history.
 */
const TemplateEditorRoot = ({
  children,
  value,
  defaultValue = DEFAULT_TEMPLATE,
  onChange,
  gridSize = 1,
}: TemplateEditorRootProps) => {
  // A value that is no template, or whose cells overlap, is never drawn as given.
  const valid = useMemo(
    () => (value === undefined ? undefined : (normalizeTemplate(value) ?? DEFAULT_TEMPLATE)),
    [value],
  );
  const [template = DEFAULT_TEMPLATE, setTemplate] = useControllableState({
    prop: valid,
    defaultProp: defaultValue,
    onChange,
  });
  const [selection, setSelection] = useState(NO_SELECTION);
  const [draft, setDraft] = useState<Template>();
  const { canUndo, canRedo, record, undo, redo, clear } = useHistory<TemplateSnapshot>();

  // Edits read through a ref so two in one tick never build on a stale template.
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

  // The drag in progress, by number: one that has been cancelled or overtaken no longer draws or writes.
  const drag = useRef<{ id: number; shown?: Template }>({ id: 0 });
  const endDrag = useCallback(() => {
    drag.current = { id: drag.current.id + 1 };
    setDraft(undefined);
  }, []);

  const handleDrag = useCallback((): TemplateDrag => {
    endDrag();
    const { id } = drag.current;
    const from = latest.current.template;
    const live = () => drag.current.id === id;
    return {
      from,
      preview: (template) => {
        if (live()) {
          drag.current.shown = template === from ? undefined : template;
          setDraft(drag.current.shown);
        }
      },
      commit: () => {
        if (!live()) {
          return;
        }
        const { shown } = drag.current;
        endDrag();
        if (shown) {
          handleEdit(() => ({ template: shown }));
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

  const shown = draft ?? template;

  // A cell or a track that an edit took away is no longer selected.
  const active = useMemo<TemplateSelection>(
    () => ({
      cells: selection.cells.filter((id) => shown.cells.some((cell) => cell.id === id)),
      cols: selection.cols.filter((index) => index < shown.cols.length),
      rows: selection.rows.filter((index) => index < shown.rows.length),
    }),
    [shown, selection],
  );

  return (
    <TemplateEditorProvider
      template={shown}
      grid={gridSize * REM_SIZE}
      selection={active}
      onSelect={setSelection}
      onEdit={handleEdit}
      dragging={draft !== undefined}
      onDrag={handleDrag}
      onDragCancel={endDrag}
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

const EDGES_OF_PAGE = ['left', 'right', 'header', 'footer'] as const satisfies readonly TemplateEdge[];

const ALIGNMENTS = ['start', 'center', 'end'] as const satisfies readonly TemplateCellAlign[];

const ROLES = ['body', 'header', 'footer'] as const satisfies readonly TemplateCellRole[];

/** The page sizes on offer, named by their ratio; any other size comes in with the value. */
const PAGE_SIZES = [
  { id: '16-9', name: '16:9', width: 2560, height: 1440 },
  { id: '4-3', name: '4:3', width: 1920, height: 1440 },
  { id: '1-1', name: '1:1', width: 1440, height: 1440 },
  { id: '9-16', name: '9:16', width: 1440, height: 2560 },
] as const;

/** The value every one of `cells` has for a property, or `undefined` where they differ or none is selected. */
const shared = <T,>(cells: readonly TemplateCell[], read: (cell: TemplateCell) => T): T | undefined => {
  const [first, ...rest] = cells.map(read);
  return rest.every((value) => value === first) ? first : undefined;
};

type TemplateEditorToolbarProps = Util.ThemedClassName<{}>;

/** The edits that act on the page, on the main grid, on the selected tracks and on the selected cells. */
const TemplateEditorToolbar = ({ classNames }: TemplateEditorToolbarProps) => {
  const { template, grid, selection, onEdit, canUndo, canRedo, onUndo, onRedo } =
    useTemplateEditorContext('TemplateEditor.Toolbar');
  const canDistribute = selection.cols.length > 1 || selection.rows.length > 1;
  const cells = template.cells.filter((cell) => selection.cells.includes(cell.id));
  const hasCell = cells.length > 0;
  const align = shared(cells, (cell) => cell.align ?? 'start');
  const justify = shared(cells, (cell) => cell.justify ?? 'start');
  const role = shared(cells, (cell) => cell.role);
  const stated = hasCell && cells.every((cell) => cell.role !== undefined);
  const edges = EDGES_OF_PAGE.map((edge) => hasTemplateEdge(template, edge)).join(' ');
  const size = `${template.width}:${template.height}`;

  const menu = useMenuBuilder(() => {
    const resize = (axis: TemplateAxis, count: number) =>
      onEdit((template) => ({ template: setMainCount(template, axis, count), selection: NO_SELECTION }));
    const setCells = (properties: Parameters<typeof setTemplateCellProperties>[2]) =>
      onEdit((template, { cells }) => ({ template: setTemplateCellProperties(template, cells, properties) }));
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
        'page',
        {
          label: label('template.page.label'),
          icon: 'ph--frame-corners--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          testId: 'template-editor.page-menu',
        },
        (group) => {
          for (const edge of EDGES_OF_PAGE) {
            const present = hasTemplateEdge(template, edge);
            group.action(
              `edge-${edge}`,
              {
                label: label(`template.edge.${edge}.label`),
                variant: 'toggle',
                checked: present,
                testId: `template-editor.edge.${edge}`,
              },
              () =>
                onEdit((template) => ({
                  template: setTemplateEdge(template, edge, present ? 0 : DEFAULT_TEMPLATE_EDGES[edge]),
                  selection: NO_SELECTION,
                })),
            );
          }
        },
      )
      .group(
        'size',
        {
          label: label('template.size.label'),
          icon: 'ph--resize--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          testId: 'template-editor.size',
        },
        (group) => {
          for (const { id, name, width, height } of PAGE_SIZES) {
            group.action(
              `size-${id}`,
              { label: name, checked: size === `${width}:${height}`, testId: `template-editor.size.${id}` },
              () => onEdit((template) => ({ template: setTemplateSize(template, { width, height }) })),
            );
          }
        },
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
      .group(
        'align',
        {
          label: label('template.align.label'),
          icon: 'ph--align-center-vertical-simple--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          disabled: !hasCell,
          testId: 'template-editor.align',
        },
        (group) => {
          for (const value of ALIGNMENTS) {
            group.action(
              `align-${value}`,
              {
                label: label(`template.align.${value}.label`),
                checked: align === value,
                testId: `template-editor.align.${value}`,
              },
              () => setCells({ align: value === 'start' ? undefined : value }),
            );
          }
        },
      )
      .group(
        'justify',
        {
          label: label('template.justify.label'),
          icon: 'ph--align-center-horizontal-simple--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          disabled: !hasCell,
          testId: 'template-editor.justify',
        },
        (group) => {
          for (const value of ALIGNMENTS) {
            group.action(
              `justify-${value}`,
              {
                label: label(`template.justify.${value}.label`),
                checked: justify === value,
                testId: `template-editor.justify.${value}`,
              },
              () => setCells({ justify: value === 'start' ? undefined : value }),
            );
          }
        },
      )
      .group(
        'role',
        {
          label: label('template.role.label'),
          icon: 'ph--text-aa--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          disabled: !hasCell,
          testId: 'template-editor.role',
        },
        (group) => {
          group.action(
            'role-auto',
            {
              label: label('template.role.auto.label'),
              checked: hasCell && !stated && role === undefined,
              testId: 'template-editor.role.auto',
            },
            () => setCells({ role: undefined }),
          );
          for (const value of ROLES) {
            group.action(
              `role-${value}`,
              {
                label: label(`template.role.${value}.label`),
                checked: role === value,
                testId: `template-editor.role.${value}`,
              },
              () => setCells({ role: value }),
            );
          }
        },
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
    // `template` is read for the page's edges and size only, which `edges` and `size` stand for.
  }, [
    grid,
    edges,
    size,
    canUndo,
    canRedo,
    canDistribute,
    hasCell,
    align,
    justify,
    role,
    stated,
    onEdit,
    onUndo,
    onRedo,
  ]);

  return <ActionToolbar {...menu} alwaysActive data-testid='template-editor.toolbar' classNames={classNames} />;
};

TemplateEditorToolbar.displayName = 'TemplateEditor.Toolbar';

//
// Content
//

/** What a cell draws in place of its label; a way to show a template with what would fill it. */
type TemplateCellRenderer = (cell: TemplateCell, state: { role: TemplateCellRole; selected: boolean }) => ReactNode;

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
 * the selected cell a track at a time and Delete removes it; Escape drops a drag in progress.
 */
const TemplateEditorContent = Util.composable<HTMLDivElement, TemplateEditorContentProps>(
  ({ renderCell, ...props }, forwardedRef) => {
    const { dragging, onSelect, onEdit, onDragCancel, onUndo, onRedo } =
      useTemplateEditorContext('TemplateEditor.Content');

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
        if (dragging) {
          onDragCancel();
        } else {
          onSelect(NO_SELECTION);
        }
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

type Draft = { placement: Placement; valid: boolean };

type Drawing = { origin: { col: number; row: number }; x: number; y: number; moved: boolean };

const TemplatePage = ({ renderCell }: { renderCell?: TemplateCellRenderer }) => {
  const { template } = useTemplateEditorContext('TemplateEditor.Page');
  const ratio = template.width / template.height;
  return (
    <div
      className='relative ms-6 mt-6'
      // As wide as the space allows, beside its rulers, without the ratio making it taller than the space.
      style={{ aspectRatio: ratio, width: `min(100cqw - 1.5rem, (100cqh - 1.5rem) * ${ratio})` }}
    >
      {/* The page is drawn by the same view a template is presented through, and the editor's parts lie over it. */}
      <TemplateView.Root template={template} classNames='dx-cover'>
        <TrackRuler axis='cols' />
        <TrackRuler axis='rows' />
        <TemplateSurface renderCell={renderCell} />
      </TemplateView.Root>
    </div>
  );
};

/** The page itself: what a pointer is measured against, and where a drag across empty tracks draws a cell. */
const TemplateSurface = ({ renderCell }: { renderCell?: TemplateCellRenderer }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, selection, onSelect, onEdit } = useTemplateEditorContext('TemplateEditor.Page');
  const { cols, rows } = TemplateView.useTemplateView('TemplateEditor.Page');
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState<Draft>();
  const drawing = useRef<Drawing | undefined>(undefined);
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
    <TemplatePageProvider element={element}>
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
        {renderCell &&
          template.cells.map((cell) => (
            <TemplateView.Cell
              key={cell.id}
              placement={cell}
              align={cell.align}
              justify={cell.justify}
              classNames={mx('pointer-events-none', cell.classNames)}
            >
              {renderCell(cell, {
                role: templateCellRole(template, cell),
                selected: selection.cells.includes(cell.id),
              })}
            </TemplateView.Cell>
          ))}
        {template.cells.map((cell) => (
          <CellFrame key={cell.id} cell={cell} labelled={!renderCell} />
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
    </TemplatePageProvider>
  );
};

type TemplatePageContextValue = {
  /** The page as drawn, which a pointer is measured against. */
  element: HTMLElement | null;
};

const [TemplatePageProvider, useTemplatePage] = createContext<TemplatePageContextValue>('TemplateEditor.Content');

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

type AxisProps = { axis: TemplateAxis };

/** The lines of an axis, and how long the axis is, in canvas pixels. */
const useAxis = (axis: TemplateAxis, consumer: string) => {
  const { template, cols, rows } = TemplateView.useTemplateView(consumer);
  const horizontal = axis === 'cols';
  return { horizontal, lines: horizontal ? cols : rows, total: horizontal ? template.width : template.height };
};

/** The tracks of an axis along the page's edge: a press selects one, and with Shift, Cmd or Ctrl held adds another. */
const TrackRuler = ({ axis }: AxisProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, selection, onSelect } = useTemplateEditorContext('TemplateEditor.Ruler');
  const { horizontal, lines, total } = useAxis(axis, 'TemplateEditor.Ruler');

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
  const { selection } = useTemplateEditorContext('TemplateEditor.Bands');
  const { horizontal, lines, total } = useAxis(axis, 'TemplateEditor.Bands');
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
  const { horizontal, lines, total } = useAxis(axis, 'TemplateEditor.Guides');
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
  drag: TemplateDrag;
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
  const { template, grid, onEdit, onDrag } = useTemplateEditorContext('TemplateEditor.Guides');
  const page = useTemplatePage('TemplateEditor.Guides');
  const { horizontal, lines, total } = useAxis(axis, 'TemplateEditor.Guides');
  const active = useRef<GuideDrag | undefined>(undefined);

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
      moveGuide(drag.from, axis, index, pointer.at + offset, { snapDistance: SNAP_DISTANCE / pointer.scale, grid }),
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
    const step = (grid > 0 ? grid : REM_SIZE) * (event.shiftKey ? KEY_STRIDE : 1);
    onEdit(
      (template) => ({ template: moveGuide(template, axis, index, lines[index + 1] + direction * step, { grid }) }),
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
        aria-label={t(horizontal ? 'template.guide-columns.label' : 'template.guide-rows.label')}
        aria-valuenow={round(line / REM_SIZE, 2)}
        aria-valuemin={round(lines[index] / REM_SIZE, 2)}
        aria-valuemax={round(lines[index + 2] / REM_SIZE, 2)}
        aria-valuetext={`${round(line / REM_SIZE, 2)}rem`}
        data-testid={`template-editor.guide.${axis}`}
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

const ROLE_LABELS: Record<TemplateCellRole, string> = {
  body: 'template.role.body.label',
  header: 'template.role.header.label',
  footer: 'template.role.footer.label',
};

type CellDrag = {
  /** The track the pointer took hold of the cell in, and where the cell then stood. */
  grab: { col: number; row: number };
  origin: Placement;
  drag: TemplateDrag;
};

const samePlacement = (a: Placement, b: Placement): boolean =>
  a.col === b.col && a.row === b.row && a.colSpan === b.colSpan && a.rowSpan === b.rowSpan;

/** Shows the cell `id` at `placement` for a drag: back where the drag found it, or there if it may stand there. */
const previewPlacement = (drag: TemplateDrag, id: string, origin: Placement, placement: Placement) => {
  const next = placeTemplateCell(drag.from, id, placement);
  // A placement the cell may not take leaves it where the drag last put it.
  if (next !== drag.from || samePlacement(origin, placement)) {
    drag.preview(next);
  }
};

type CellFrameProps = { cell: TemplateCell; labelled: boolean };

/**
 * A cell's frame over its tracks: what is pressed to select it and dragged to move it a whole track at a time, onto
 * tracks no other cell covers. It names the cell; a double click, or Enter, renames it.
 */
const CellFrame = ({ cell, labelled }: CellFrameProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, selection, onSelect, onEdit, onDrag } = useTemplateEditorContext('TemplateEditor.Cell');
  const { element } = useTemplatePage('TemplateEditor.Cell');
  const { cols, rows } = TemplateView.useTemplateView('TemplateEditor.Cell');
  const active = useRef<CellDrag | undefined>(undefined);
  const [naming, setNaming] = useState<string>();
  const isSelected = selection.cells.includes(cell.id);
  const role = templateCellRole(template, cell);
  const { col, row, colSpan, rowSpan } = cell;
  const name = cell.name ?? t(ROLE_LABELS[role]);

  const trackUnder = (event: { clientX: number; clientY: number }): { col: number; row: number } | undefined => {
    if (!element) {
      return undefined;
    }
    const { x, y } = pagePosition(element, template, event);
    return { col: trackIndexAt(cols, x), row: trackIndexAt(rows, y) };
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const grab = trackUnder(event);
    if (!grab || event.button !== 0 || naming !== undefined) {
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
      col: clamp(origin.col + at.col - grab.col, 0, template.cols.length - origin.colSpan),
      row: clamp(origin.row + at.row - grab.row, 0, template.rows.length - origin.rowSpan),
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
    onEdit((template) => ({ template: renameTemplateCell(template, cell.id, text) }));
  };

  return (
    <div
      role='option'
      tabIndex={0}
      aria-selected={isSelected}
      aria-label={name}
      data-testid='template-editor.cell'
      data-cell={cell.id}
      data-region={templateCellKey(cell)}
      data-role={role}
      data-placement={`${col} ${row} ${colSpan} ${rowSpan}`}
      className={mx(
        'absolute z-[1] grid place-items-center overflow-hidden border border-separator',
        labelled && 'bg-group-surface',
        'outline-none cursor-grab active:cursor-grabbing touch-none select-none',
        'aria-selected:z-[2] aria-selected:border-focus',
      )}
      style={boxStyle(template, placementRect(cols, rows, cell))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onDoubleClick={() => setNaming(cell.name ?? '')}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && naming === undefined) {
          event.preventDefault();
          setNaming(cell.name ?? '');
        }
      }}
    >
      {naming !== undefined ? (
        <Input.Root
          autoFocus
          aria-label={t('template.cell-name.label')}
          placeholder={t('template.cell-name.placeholder')}
          data-testid='template-editor.cell-name'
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
      ) : (
        labelled && <span className='text-sm text-fg-subtle'>{name}</span>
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

type CellResize = { horizontal: HandleEdge; vertical: HandleEdge; origin: Placement; drag: TemplateDrag };

/**
 * A handle on each edge and corner of the one selected cell. Dragging one takes the edge to the guide nearest the
 * pointer, never over another cell. Drawn over the guides' own handles, which run along the same lines.
 */
const CellHandles = ({ cell }: { cell: TemplateCell }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { template, onDrag } = useTemplateEditorContext('TemplateEditor.CellHandles');
  const { element } = useTemplatePage('TemplateEditor.CellHandles');
  const { cols, rows } = TemplateView.useTemplateView('TemplateEditor.CellHandles');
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
    const { x, y } = pagePosition(element, template, event);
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
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={handlePointerCancel}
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
