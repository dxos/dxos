//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import * as String from 'effect/String';
import React, { type MouseEvent, type WheelEvent, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { type Type } from '@dxos/echo';
import { log } from '@dxos/log';
import { useAttention } from '@dxos/react-ui-attention';
import {
  DxEditRequest,
  type DxGridAxisMeta,
  type DxGridElement,
  type DxGridPlane,
  type DxGridPlaneRange,
  FitWidthBox,
  Grid,
  type GridAddressing,
  type GridAwareness,
  type GridContentProps,
  closestCell,
  gridSeparatorBlockEnd,
  gridSeparatorInlineEnd,
} from '@dxos/react-ui-grid';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { type InsertRowResult, ModalController, type TableModel, type TablePresentation } from '../../model/index.ts';
import { tableButtons, tableControls } from '../../util/index.ts';
import { type OnCreateHandler, type TableCellEditorProps, TableValueEditor } from '../TableCellEditor/index.ts';
import { ColumnActionsMenu } from './ColumnActionsMenu.tsx';
import { ColumnSettings } from './ColumnSettings.tsx';
import { useTableFitWidth } from './fit.ts';
import { RowActionsMenu } from './RowActionsMenu.tsx';
import { type TableController } from './Table.tsx';
import { useTableContext } from './TableContext.ts';

const columnDefault = { grid: { minSize: 80, maxSize: 640 } };
const rowDefault = { frozenRowsStart: { readonly: true, focusUnfurl: false } };
const emptyColumnMeta = Atom.make<DxGridAxisMeta>({ grid: {} });
const emptyRowsAtom = Atom.make<unknown[]>([]);
const emptyCellUpdateAtom = Atom.make<number>(0);

//
// Content
//

const TABLE_CONTENT_NAME = 'Table.Content';

export type TableContentProps = {
  schema?: Type.AnyEntity;
  model?: TableModel;
  presentation?: TablePresentation;
  // TODO(burdon): Factor out attention.
  ignoreAttention?: boolean;
  attendableId?: string;
  /** Shares each user's cell selection with the table's other viewers. */
  awareness?: GridAwareness;
  onCreate?: OnCreateHandler;
  onRowClick?: (row: any) => void;
  testId?: string;
  /** `width` shows the table inert at `FIT_WIDTH_SCALE`, its first fields filling the box's width and its rows cropped: a card. */
  fit?: 'width';
};

export const TableContent = Util.composable<HTMLDivElement, TableContentProps>(
  (
    {
      schema,
      model,
      presentation,
      ignoreAttention,
      attendableId,
      awareness,
      onCreate,
      onRowClick,
      testId,
      fit,
      ...props
    },
    forwardedRef,
  ) => {
    const registry = useContext(RegistryContext);
    const [dxGrid, setDxGrid] = useState<DxGridElement | null>(null);
    const { hasAttention } = useAttention(attendableId ?? model?.id ?? 'table');
    const modals = useMemo(() => new ModalController(registry), [registry]);
    const columnMeta = useAtomValue(model?.columnMeta ?? emptyColumnMeta);
    // Subscribe to rows atom to trigger re-render when rows change.
    const rows = useAtomValue(model?.rows ?? emptyRowsAtom);
    // Subscribe to cell update counter to trigger re-render when individual cells change.
    const cellUpdateCounter = useAtomValue(model?.cellUpdate ?? emptyCellUpdateAtom);
    // Derive column count from columnMeta (reactive) with fallback.
    const columnCount = Object.keys(columnMeta.grid).length || model?.projection.getFields().length || 0;

    const draftRowCount = model?.getDraftRowCount() ?? 0;

    // Cells are named by field and row object, so a selection stays on its record through sorting and filtering.
    const addressing = useMemo<GridAddressing | undefined>(() => {
      if (!model) {
        return undefined;
      }

      // `rows` is read from the model, where it is typed; the subscription above is what re-runs this.
      const fields = model.projection.getFields();
      const sortedRows = model.getRows();
      const rowIndex = new Map(sortedRows.map((row, index) => [row.id, index]));
      return {
        toId: (position) => {
          const field = fields[model.getFieldIndex(position.plane, position.col) ?? -1];
          const row =
            position.plane === 'grid' || position.plane === 'frozenColsStart' ? sortedRows[position.row] : undefined;
          return field && row ? { col: field.id, row: row.id } : undefined;
        },
        toPosition: ({ col, row }) => {
          const fieldIndex = fields.findIndex((field) => field.id === col);
          const index = rowIndex.get(row);
          if (fieldIndex < 0 || index === undefined) {
            return undefined;
          }

          return fieldIndex < model.pinColumns
            ? { plane: 'frozenColsStart', col: model.selectionColumns + fieldIndex, row: index }
            : { plane: 'grid', col: fieldIndex - model.pinColumns, row: index };
        },
      };
    }, [model, rows, columnMeta]);

    const frozen = useMemo(() => {
      const noActionColumn =
        model?.features.dataEditable === false &&
        model?.features.schemaEditable === false &&
        model.rowActions.length === 0;

      return {
        frozenRowsStart: 1,
        frozenRowsEnd: model?.features.dataEditable === false ? draftRowCount : Math.max(1, draftRowCount),
        frozenColsStart: model?.frozenColsStart ?? 0,
        frozenColsEnd: noActionColumn ? 0 : 1,
      };
    }, [model, draftRowCount, columnCount]);

    const fitWidth = useTableFitWidth({
      grid: fit === 'width' ? dxGrid : null,
      model,
      rows,
      cellUpdate: cellUpdateCounter,
      columnMeta,
      actionColumn: frozen.frozenColsEnd > 0,
    });
    const fitFrozen = useMemo(
      () => (fit === 'width' ? { ...frozen, frozenColsStart: fitWidth.frozenColsStart } : frozen),
      [fit, frozen, fitWidth.frozenColsStart],
    );

    const getCells = useCallback<NonNullable<GridContentProps['getCells']>>(
      (range: DxGridPlaneRange, plane: DxGridPlane) => presentation?.getCells(range, plane) ?? {},
      [presentation],
    );

    useEffect(() => {
      if (!dxGrid || !presentation) {
        return;
      }

      dxGrid.getCells = getCells;
    }, [dxGrid, presentation, getCells]);

    // Trigger grid update when rows or cell values change.
    useEffect(() => {
      if (!dxGrid) {
        return;
      }

      dxGrid.updateCells(true);
      dxGrid.requestUpdate();
    }, [dxGrid, rows, cellUpdateCounter]);

    const handleInsertRowResult = useCallback(
      (insertResult?: InsertRowResult) => {
        if (insertResult === 'draft') {
          requestAnimationFrame(() => {
            dxGrid?.setFocus({ plane: 'frozenRowsEnd', col: 0, row: 0 });
            dxGrid?.refocus();
          });
        } else {
          requestAnimationFrame(() => {
            dxGrid?.setFocus({ plane: 'grid', col: 0, row: model ? model.getRowCount() - 1 : 0 });
            dxGrid?.refocus();
          });
        }
      },
      [model, dxGrid],
    );

    const handleSave = useCallback(() => {
      dxGrid?.updateCells(true);
      dxGrid?.requestUpdate();
    }, [dxGrid]);

    const handleSaveDraftRow = useCallback(
      (rowIndex = 0) => {
        if (model && dxGrid) {
          const didCommitSuccessfully = model.commitDraftRow(rowIndex);
          if (didCommitSuccessfully) {
            requestAnimationFrame(() => {
              dxGrid.scrollToEndRow();
            });
          }
        }
      },
      [model, dxGrid],
    );

    const handleGridClick = useCallback(
      (event: MouseEvent) => {
        const cell = closestCell(event.target as HTMLElement);
        if (cell) {
          const { row: rowIndex, plane } = cell;
          if (onRowClick) {
            if (plane === 'grid') {
              const row = model?.getRowAt(rowIndex);
              row && onRowClick(row);
            } else {
              onRowClick(cell);
            }
          }

          if (model?.features.selection.enabled && model?.selection.selectionMode === 'single') {
            model.selection.toggleSelectionForRowIndex(rowIndex);
          }
        }

        if (!modals) {
          return;
        }

        const buttonSelector = Object.values(tableButtons)
          .map((button) => `button[${button.attr}]`)
          .join(',');

        const tableButtonElement = (event.target as HTMLElement).closest(buttonSelector) as HTMLElement;
        if (tableButtonElement) {
          const button = Object.values(tableButtons).find((btn) => tableButtonElement.hasAttribute(btn.attr));
          if (!button) {
            return;
          }

          modals.setTrigger(tableButtonElement);
          const data = button.getData(tableButtonElement);
          switch (data.type) {
            case 'rowMenu': {
              modals.showRowMenu(data.rowIndex);
              break;
            }
            case 'columnSettings': {
              modals.showColumnMenu(data.fieldId);
              break;
            }
            case 'newColumn': {
              modals.showColumnCreator();
              break;
            }
            case 'sort': {
              model?.toggleSort(data.fieldId);
              break;
            }
            case 'saveDraftRow': {
              handleSaveDraftRow();
              break;
            }
          }
          return;
        }

        const controlSelector = Object.values(tableControls)
          .map((control) => `input[${control.attr}]`)
          .join(',');

        const controlElement = (event.target as HTMLElement).closest(controlSelector) as HTMLElement;
        if (controlElement) {
          const control = Object.values(tableControls).find((ctrl) => controlElement.hasAttribute(ctrl.attr));
          if (!control) {
            return;
          }

          const data = control.getData(controlElement);
          switch (data.type) {
            case 'checkbox': {
              if (data.header) {
                model?.selection.setSelection(model.selection.allRowsSelected ? 'none' : 'all');
              } else {
                model?.selection.toggleSelectionForRowIndex(data.rowIndex);
              }
              break;
            }
            case 'switch': {
              if (model) {
                model.updateCellData({ row: data.rowIndex, col: data.colIndex, plane: data.plane }, (value) => !value);
              }
              break;
            }
          }
        }
      },
      [model, modals, dxGrid],
    );

    const handleFocus = useCallback<NonNullable<TableCellEditorProps['onFocus']>>(
      (increment, delta, cell) => {
        if (dxGrid && model) {
          if (cell?.plane === 'grid' && cell?.row >= model.getRowCount() - 1 && increment !== 'col') {
            handleInsertRowResult(draftRowCount < 1 ? model.insertRow() : 'final');
          } else if (cell?.plane === 'frozenRowsEnd' && increment === 'row') {
            handleSaveDraftRow(cell.row);
            handleInsertRowResult(model.insertRow());
          } else {
            dxGrid.refocus(increment, delta);
          }
        }
      },
      [dxGrid, model],
    );

    const handleKeyDown = useCallback<NonNullable<GridContentProps['onKeyDown']>>(
      (event) => {
        if (!model?.features.dataEditable) {
          return;
        }

        const cell = closestCell(event.target);
        // A header has no data to copy, and copying nothing would empty the clipboard.
        if (!cell || model.getCellType(cell) === 'header') {
          return;
        }

        // Handle Meta+C (Copy) and Meta+V (Paste) commands
        if (event.metaKey || event.ctrlKey) {
          switch (event.key) {
            case 'c': {
              // Copy focused cell's text content to clipboard
              try {
                const cellData = model.getCellData(cell);
                const textContent = cellData?.toString() ?? '';
                void navigator.clipboard.writeText(textContent);
                event.preventDefault();
              } catch (error) {
                log.catch(error);
              }
              break;
            }
            case 'v': {
              // Paste clipboard content to focused cell
              event.preventDefault();
              void navigator.clipboard.readText().then((clipboardText) => {
                try {
                  // Attempt to set the cell's content to clipboard content
                  model.setCellData(cell, String.trim(clipboardText).replace(/[\n\r]+/, ' '));
                  handleSave();
                } catch {
                  // If validation fails, emit a DxEditRequest event with initialContent from clipboard
                  // TODO(thure): Should `dx-grid` expose a method like this?
                  const cellElement = (event.target as HTMLElement).closest(
                    '[data-dx-grid-action="cell"]',
                  ) as HTMLElement;
                  if (cellElement) {
                    const rect = cellElement.getBoundingClientRect();
                    const editRequest = new DxEditRequest({
                      cellIndex: `${cell.plane},${cell.col},${cell.row}`,
                      cellBox: {
                        insetInlineStart: rect.left,
                        insetBlockStart: rect.top,
                        inlineSize: rect.width,
                        blockSize: rect.height,
                      },
                      cellElement,
                      initialContent: clipboardText,
                    });
                    cellElement.dispatchEvent(editRequest);
                  }
                }
              });
              break;
            }
          }
        }

        switch (event.key) {
          case 'Backspace':
          case 'Delete': {
            try {
              model.setCellData(cell, undefined);
              event.preventDefault();
              handleSave();
            } catch {
              // Delete results in a validation error; don’t prevent default so dx-grid can emit an edit request.
            }
            break;
          }
        }
      },
      [model, dxGrid, handleSave],
    );

    const handleAxisResize = useCallback<NonNullable<GridContentProps['onAxisResize']>>(
      (event) => {
        if (event.axis === 'col') {
          const columnIndex = parseInt(event.index, 10);
          model?.setColumnWidth(columnIndex, event.size, event.plane);
        }
      },
      [model],
    );

    const handleWheel = useCallback(
      (event: WheelEvent) => {
        if (!ignoreAttention && !hasAttention) {
          event.stopPropagation();
        }
      },
      [hasAttention, ignoreAttention],
    );

    const handleNewColumn = useCallback(() => {
      const columns = model?.getColumnCount();
      if (dxGrid && columns) {
        dxGrid.scrollToColumn(columns - 1);
      }
    }, [model, dxGrid]);

    // Publish controller to Root.
    const { controllerRef } = useTableContext(TABLE_CONTENT_NAME);
    controllerRef.current = useMemo<TableController>(() => {
      if (!dxGrid || !presentation) {
        return {};
      }

      return {
        update: (cell) => {
          if (cell) {
            dxGrid.updateIfWithinBounds(cell, true);
          } else {
            dxGrid.updateCells(true);
            dxGrid.requestUpdate();
          }
        },
        handleInsertRowResult,
      };
    }, [dxGrid, model, presentation]);

    if (!model || !modals) {
      return <span className='dx-attention-surface' />;
    }

    const gridContent = (
      <Grid.Content
        className={mx(
          // The cursor is the app's selection colour here, as in a list; the grid's own blue ring
          // belongs to the sheet, where a selected range and a focused cell must read apart.
          // Cells sit on the host's surface too: a table is a view of a pane's content rather
          // than a sheet laid over it, so only the grid lines separate it from the panel.
          '[--dx-grid-base:var(--color-base-surface)] [--color-grid-surface:var(--color-base-surface)] [--color-grid-focus-ring:var(--color-focus)]',
          gridSeparatorInlineEnd,
          gridSeparatorBlockEnd,
        )}
        frozen={fitFrozen}
        columns={fit === 'width' ? fitWidth.columnMeta : columnMeta}
        columnDefault={columnDefault}
        rowDefault={rowDefault}
        limitRows={rows.length}
        limitColumns={fit === 'width' ? fitWidth.columns : columnCount}
        overscroll='trap'
        addressing={addressing}
        onAxisResize={handleAxisResize}
        onClick={handleGridClick}
        onKeyDownCapture={handleKeyDown}
        onWheelCapture={handleWheel}
        {...(testId && { 'data-testid': testId })}
        ref={setDxGrid}
      />
    );

    return (
      <div {...Util.composableProps(props, { classNames: 'dx-expand relative' })} ref={forwardedRef}>
        <Grid.Root id={model.id ?? 'table-grid'} awareness={awareness}>
          <TableValueEditor
            model={model}
            modals={modals}
            schema={schema}
            onFocus={handleFocus}
            onSave={handleSave}
            onCreate={onCreate}
          />
          {fit === 'width' ? <FitWidthBox fit={fitWidth.fit}>{gridContent}</FitWidthBox> : gridContent}
          <RowActionsMenu model={model} modals={modals} />
          <ColumnActionsMenu model={model} modals={modals} />
          <ColumnSettings model={model} modals={modals} onNewColumn={handleNewColumn} />
        </Grid.Root>
      </div>
    );
  },
);

TableContent.displayName = TABLE_CONTENT_NAME;
