//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, { type PropsWithChildren, useCallback, useMemo } from 'react';

import { createContext, useControllableState } from '@dxos/react-hooks';
import { type Grid, type GridCell, GridEditor, setGridCellProperties } from '@dxos/react-ui-grid-layout';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';

import { translationKey } from '#translations';

import {
  DEFAULT_TEMPLATE_EDGES,
  DEFAULT_TEMPLATE_UNIT,
  type Template,
  TEMPLATE_REM_SIZE,
  type TemplateCellRole,
  type TemplateEdge,
  hasTemplateEdge,
  isTemplate,
  makeTemplate,
  normalizeTemplate,
  setTemplateEdge,
  setTemplateSize,
  setTemplateUnit,
  templateCellRole,
} from '../../template/index.ts';

type TemplateEditorContextValue = {
  /** The whole page, whichever of its grids is being edited. */
  template: Template;
};

const [TemplateEditorProvider, useTemplateEditorContext] = createContext<TemplateEditorContextValue>('TemplateEditor');

const DEFAULT_TEMPLATE = makeTemplate();

const label = (key: string): Theme.Label => [key, { ns: translationKey }];

//
// Root
//

type TemplateEditorRootProps = PropsWithChildren<{
  value?: Template;
  defaultValue?: Template;
  onChange?: (template: Template) => void;
}>;

/**
 * Edits a page layout. Everything that edits a grid is the grid editor's; a page adds only what a grid has none of:
 * the size of its canvas, the unit its guides are put on, the tracks at its edges and what each cell is for.
 */
const TemplateEditorRoot = ({
  children,
  value,
  defaultValue = DEFAULT_TEMPLATE,
  onChange,
}: TemplateEditorRootProps) => {
  // A value that is no template is never drawn as given.
  const valid = useMemo(
    () => (value === undefined ? undefined : (normalizeTemplate(value) ?? DEFAULT_TEMPLATE)),
    [value],
  );
  const [template = DEFAULT_TEMPLATE, setTemplate] = useControllableState({
    prop: valid,
    defaultProp: defaultValue,
    onChange,
  });

  // The grid editor keeps the page's own fields on the value it writes, so what it writes is a template.
  const handleChange = useCallback(
    (grid: Grid) => {
      if (isTemplate(grid)) {
        setTemplate(grid);
      }
    },
    [setTemplate],
  );

  return (
    <TemplateEditorProvider template={template}>
      <GridEditor.Root
        value={template}
        onChange={handleChange}
        size={template}
        rem={TEMPLATE_REM_SIZE}
        unit={template.unit ?? DEFAULT_TEMPLATE_UNIT}
        // A page's cells are where a slide's content goes, so a track with no cell would hold nothing.
        fillTracks
      >
        {children}
      </GridEditor.Root>
    </TemplateEditorProvider>
  );
};

TemplateEditorRoot.displayName = 'TemplateEditor.Root';

//
// Toolbar
//

const EDGES_OF_PAGE = ['left', 'right', 'header', 'footer'] as const satisfies readonly TemplateEdge[];

const ROLES = ['body', 'header', 'footer'] as const satisfies readonly TemplateCellRole[];

/** The page sizes on offer, named by their ratio; any other size comes in with the value. */
const PAGE_SIZES = [
  { id: '16-9', name: '16:9', width: 2560, height: 1440 },
  { id: '4-3', name: '4:3', width: 1920, height: 1440 },
  { id: '1-1', name: '1:1', width: 1440, height: 1440 },
  { id: '9-16', name: '9:16', width: 1440, height: 2560 },
] as const;

/** The units on offer for the lines a dragged guide is put on, in `rem`; any other comes in with the value. */
const UNITS = [0.25, 0.5, 1, 2, 4] as const;

/** The value every one of `cells` has for a property, or `undefined` where they differ or none is selected. */
const shared = <T,>(cells: readonly GridCell[], read: (cell: GridCell) => T): T | undefined => {
  const [first, ...rest] = cells.map(read);
  return rest.every((value) => value === first) ? first : undefined;
};

type TemplateEditorToolbarProps = Util.ThemedClassName<{}>;

/** The grid editor's toolbar with the page's own settings: its edges, its size, its unit and the role of a cell. */
const TemplateEditorToolbar = ({ classNames }: TemplateEditorToolbarProps) => {
  const { template } = useTemplateEditorContext('TemplateEditor.Toolbar');
  const { grid, selection, onEdit, onEditValue } = GridEditor.useGridEditor('TemplateEditor.Toolbar');
  const cells = grid.cells.filter((cell) => selection.cells.includes(cell.id));
  const hasCell = cells.length > 0;
  const role = shared(cells, (cell) => cell.role);
  const stated = hasCell && cells.every((cell) => cell.role !== undefined);
  const edges = EDGES_OF_PAGE.map((edge) => hasTemplateEdge(grid, edge)).join(' ');
  const size = `${template.width}:${template.height}`;
  const unit = template.unit ?? DEFAULT_TEMPLATE_UNIT;

  const gridActions = useCallback<GridEditor.MenuExtension>(
    (menu) =>
      menu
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
            const present = edges.split(' ');
            EDGES_OF_PAGE.forEach((edge, index) => {
              const has = present[index] === 'true';
              group.action(
                `edge-${edge}`,
                {
                  label: label(`template.edge.${edge}.label`),
                  variant: 'toggle',
                  checked: has,
                  testId: `template-editor.edge.${edge}`,
                },
                () =>
                  onEdit((grid) => ({
                    grid: setTemplateEdge(grid, edge, has ? 0 : DEFAULT_TEMPLATE_EDGES[edge]),
                    selection: GridEditor.NO_SELECTION,
                  })),
              );
            });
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
                () => onEditValue((value) => (isTemplate(value) ? setTemplateSize(value, { width, height }) : value)),
              );
            }
          },
        )
        .group(
          'unit',
          {
            label: label('template.unit.label'),
            icon: 'ph--ruler--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            testId: 'template-editor.unit',
          },
          (group) => {
            for (const value of UNITS) {
              group.action(
                `unit-${value}`,
                { label: `${value}rem`, checked: unit === value, testId: `template-editor.unit.${value}` },
                () => onEditValue((template) => (isTemplate(template) ? setTemplateUnit(template, value) : template)),
              );
            }
          },
        ),
    [edges, size, unit, onEdit, onEditValue],
  );

  const cellActions = useCallback<GridEditor.MenuExtension>(
    (menu) =>
      menu.separator('line').group(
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
          const setRole = (role: TemplateCellRole | undefined) =>
            onEdit((grid, { cells }) => ({ grid: setGridCellProperties(grid, cells, { role }) }));
          group.action(
            'role-auto',
            {
              label: label('template.role.auto.label'),
              checked: hasCell && !stated && role === undefined,
              testId: 'template-editor.role.auto',
            },
            () => setRole(undefined),
          );
          for (const value of ROLES) {
            group.action(
              `role-${value}`,
              {
                label: label(`template.role.${value}.label`),
                checked: role === value,
                testId: `template-editor.role.${value}`,
              },
              () => setRole(value),
            );
          }
        },
      ),
    [hasCell, stated, role, onEdit],
  );

  return <GridEditor.Toolbar classNames={classNames} gridActions={gridActions} cellActions={cellActions} />;
};

TemplateEditorToolbar.displayName = 'TemplateEditor.Toolbar';

//
// Content
//

const ROLE_LABELS: Record<TemplateCellRole, string> = {
  body: 'template.role.body.label',
  header: 'template.role.header.label',
  footer: 'template.role.footer.label',
};

/** What the cells of the grid at `path` are for where they and their rows do not say: what the cell around it is. */
const inheritedRole = (template: Template, path: readonly string[]): TemplateCellRole | undefined =>
  path.reduce<{ grid: Grid | undefined; role: TemplateCellRole | undefined }>(
    ({ grid, role }, id) => {
      const cell = grid?.cells.find((cell) => cell.id === id);
      const own = grid && cell ? templateCellRole(grid, cell) : undefined;
      return { grid: cell?.grid, role: cell?.role === undefined && own === 'body' ? (role ?? own) : own };
    },
    { grid: template, role: undefined },
  ).role;

type TemplateEditorContentProps = Pick<GridEditor.ContentProps, 'renderCell'>;

/** The grid editor's page, each cell called by what it is for until it has a name. */
const TemplateEditorContent = Util.composable<HTMLDivElement, TemplateEditorContentProps>(
  ({ renderCell, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { template } = useTemplateEditorContext('TemplateEditor.Content');
    const { path } = GridEditor.useGridEditor('TemplateEditor.Content');
    const inherited = useMemo(() => inheritedRole(template, path), [template, path]);
    const describeCell = useCallback<GridEditor.CellDescriber>(
      (grid, cell) => {
        const own = templateCellRole(grid, cell);
        const role = cell.role === undefined && own === 'body' ? (inherited ?? own) : own;
        return { label: t(ROLE_LABELS[role]), role };
      },
      [inherited, t],
    );
    return <GridEditor.Content {...props} renderCell={renderCell} describeCell={describeCell} ref={forwardedRef} />;
  },
);

TemplateEditorContent.displayName = 'TemplateEditor.Content';

export {
  TemplateEditorContent as Content,
  TemplateEditorRoot as Root,
  TemplateEditorToolbar as Toolbar,
  useTemplateEditorContext as useTemplateEditor,
};

export type {
  TemplateEditorContentProps as ContentProps,
  TemplateEditorRootProps as RootProps,
  TemplateEditorToolbarProps as ToolbarProps,
};
