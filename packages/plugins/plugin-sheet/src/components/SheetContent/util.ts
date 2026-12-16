//
// Copyright 2024 DXOS.org
//

import { useEffect, useState } from 'react';

import { inRange } from '@dxos/compute-hyperformula';
import { Doc } from '@dxos/echo-doc';
import { cellClassesForFieldType, parseValue } from '@dxos/react-ui-form';
import {
  type DxGridAxisMeta,
  type DxGridCellValue,
  type DxGridElement,
  type DxGridPlane,
  type DxGridPlaneCells,
  type DxGridPlaneRange,
  type GridContentProps,
  colToA1Notation,
  commentedClassName,
  rowToA1Notation,
} from '@dxos/react-ui-grid';
import { mx } from '@dxos/ui-theme';

import { SheetRange, SheetUtil } from '#types';

import { type SheetModel } from '../../model/index.ts';
import { highlightForeground } from './highlight.ts';

const createDxGridColumns = (model: SheetModel): DxGridAxisMeta => {
  return model.sheet.columns.reduce(
    (acc: DxGridAxisMeta, columnId, numericIndex) => {
      if (model.sheet.columnMeta[columnId] && model.sheet.columnMeta[columnId].size) {
        acc.grid[numericIndex] = {
          size: model.sheet.columnMeta[columnId].size,
          resizeable: true,
        };
      }
      return acc;
    },
    { grid: {} },
  );
};

const createDxGridRows = (model: SheetModel): DxGridAxisMeta => {
  return model.sheet.rows.reduce(
    (acc: DxGridAxisMeta, rowId, numericIndex) => {
      if (model.sheet.rowMeta[rowId] && model.sheet.rowMeta[rowId].size) {
        acc.grid[numericIndex] = {
          size: model.sheet.rowMeta[rowId].size,
          resizeable: true,
        };
      }
      return acc;
    },
    { grid: {} },
  );
};

export const projectCellProps = (model: SheetModel, col: number, row: number): DxGridCellValue => {
  const address = { col, row };
  const rawValue = model.getValue(address);
  const ranges = model.sheet.ranges?.filter(({ range }) =>
    inRange(SheetUtil.rangeFromIndex(model.sheet, range), address),
  );
  const threadRefs = undefined;
  // TODO(wittjosiah): Update this to get threads via relations.
  // model.sheet.threads
  //   ?.filter((thread) => {
  //     const range = thread.target?.anchor && SheetUtil.rangeFromAnchor(model.sheet, thread.target!.anchor);
  //     return thread && range ? inRange(range, address) : false;
  //   })
  //   .map((thread) => Obj.getURI(thread!))
  //   .join(' ');

  const description = model.getValueDescription(address);
  const type = description?.type;
  const format = description?.format;
  const classNames = ranges?.map(SheetRange.cellClassNameForRange).reverse();

  const value = parseValue({ type, format, value: rawValue });
  const background = ranges && SheetRange.cellBackgroundForRanges(ranges);
  // A cell that waits on a function call's first result shows that it is loading, rather than a value it does not have.
  const pending = model.isPending(address);
  return {
    // A plain number reads in the viewer's locale (grouping, decimal mark); a formatted one keeps its format.
    value: pending ? '…' : typeof value === 'number' && !format ? value.toLocaleString() : value,
    className: mx(
      cellClassesForFieldType({ type, format }),
      pending && 'text-description',
      threadRefs && commentedClassName,
      classNames,
    ),
    background,
    foreground: highlightForeground(background),
    dataRefs: threadRefs,
  };
};
const gridCellGetter = (model: SheetModel) => {
  // TODO(thure): Actually use the cache.
  const cachedGridCells: DxGridPlaneCells = {};
  return (nextBounds: DxGridPlaneRange): DxGridPlaneCells => {
    [...Array(nextBounds.end.col - nextBounds.start.col)].forEach((_, c0) => {
      return [...Array(nextBounds.end.row - nextBounds.start.row)].forEach((_, r0) => {
        const col = nextBounds.start.col + c0;
        const row = nextBounds.start.row + r0;
        cachedGridCells[`${col},${row}`] = projectCellProps(model, col, row);
      });
    });
    return cachedGridCells;
  };
};

export const rowLabelCell = (row: number) => ({
  value: rowToA1Notation(row),
  className: 'bg-axis-surface! text-axis-text text-end pe-1',
  resizeHandle: 'row',
});

export const colLabelCell = (col: number) => ({
  value: colToA1Notation(col),
  className: 'bg-axis-surface! text-axis-text',
  resizeHandle: 'col',
});

const cellGetter = (model: SheetModel) => {
  const getGridCells = gridCellGetter(model);
  return (nextBounds: DxGridPlaneRange, plane: DxGridPlane): DxGridPlaneCells => {
    switch (plane) {
      case 'grid':
        return getGridCells(nextBounds);
      case 'fixedStartStart': {
        return {
          '0,0': { className: 'bg-axis-surface!' },
        };
      }
      case 'frozenColsStart':
        return [...Array(nextBounds.end.row - nextBounds.start.row)].reduce((acc, _, r0) => {
          const r = nextBounds.start.row + r0;
          acc[`0,${r}`] = rowLabelCell(r);
          return acc;
        }, {});
      case 'frozenRowsStart':
        return [...Array(nextBounds.end.col - nextBounds.start.col)].reduce((acc, _, c0) => {
          const c = nextBounds.start.col + c0;
          acc[`${c},0`] = colLabelCell(c);
          return acc;
        }, {});
      default:
        return {};
    }
  };
};

export const useSheetModelDxGridProps = (
  dxGrid: DxGridElement | null,
  model: SheetModel,
): Pick<GridContentProps, 'columns' | 'rows'> => {
  const [columns, setColumns] = useState<DxGridAxisMeta>(createDxGridColumns(model));
  const [rows, setRows] = useState<DxGridAxisMeta>(createDxGridRows(model));

  useEffect(() => {
    const cellsAccessor = Doc.createAccessor(model.sheet, ['cells']);
    if (dxGrid) {
      dxGrid.getCells = cellGetter(model);
    }
    const handleCellsUpdate = () => {
      dxGrid?.requestUpdate('initialCells');
    };
    cellsAccessor.handle.addListener('change', handleCellsUpdate);
    const unsubscribe = model.graph.update.on(handleCellsUpdate);
    return () => {
      cellsAccessor.handle.removeListener('change', handleCellsUpdate);
      unsubscribe();
    };
  }, [model, dxGrid]);

  useEffect(() => {
    const columnMetaAccessor = Doc.createAccessor(model.sheet, ['columnMeta']);
    const rowMetaAccessor = Doc.createAccessor(model.sheet, ['rowMeta']);
    const handleColumnMetaUpdate = () => {
      setColumns(createDxGridColumns(model));
    };
    const handleRowMetaUpdate = () => {
      setRows(createDxGridRows(model));
    };
    columnMetaAccessor.handle.addListener('change', handleColumnMetaUpdate);
    rowMetaAccessor.handle.addListener('change', handleRowMetaUpdate);
    return () => {
      columnMetaAccessor.handle.removeListener('change', handleColumnMetaUpdate);
      rowMetaAccessor.handle.removeListener('change', handleRowMetaUpdate);
    };
  }, [model, dxGrid]);

  return { columns, rows };
};
