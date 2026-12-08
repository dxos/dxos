//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import { addressFromA1Notation, isFormula } from '@dxos/compute-hyperformula';
import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';

import { SheetOperation, SheetUtil } from '#types';

const handler: Operation.WithHandler<typeof SheetOperation.SetValues> = SheetOperation.SetValues.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ sheet: sheetRef, cells }) {
      const sheet = yield* Database.load(sheetRef);
      const writes = Object.entries(cells).map(([address, value]) => ({ cell: addressFromA1Notation(address), value }));
      // A fold rather than a spread, which overflows the stack on a large table.
      const rows = writes.reduce((most, { cell }) => Math.max(most, cell.row + 1), 0);
      const columns = writes.reduce((most, { cell }) => Math.max(most, cell.col + 1), 0);
      if (rows > SheetUtil.MAX_ROWS || columns > SheetUtil.MAX_COLS) {
        return yield* Effect.die(
          new Error(`A sheet holds at most ${SheetUtil.MAX_ROWS} rows and ${SheetUtil.MAX_COLS} columns.`),
        );
      }

      Obj.update(sheet, (sheet) => {
        // A cell's key is its row and column ids, so the sheet grows to hold every cell written.
        if (rows > sheet.rows.length) {
          SheetUtil.insertIndices(sheet.rows, sheet.rows.length, rows - sheet.rows.length, SheetUtil.MAX_ROWS);
        }
        if (columns > sheet.columns.length) {
          SheetUtil.insertIndices(
            sheet.columns,
            sheet.columns.length,
            columns - sheet.columns.length,
            SheetUtil.MAX_COLS,
          );
        }
        for (const { cell, value } of writes) {
          const idx = SheetUtil.addressToIndex(sheet, cell);
          const stored = isFormula(String(value)) ? SheetUtil.mapFormulaRefsToIndices(sheet, String(value)) : value;
          sheet.cells[idx] = { value: stored };
        }
      });
    }),
  ),
);

export default handler;
