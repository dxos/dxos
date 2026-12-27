//
// Copyright 2024 DXOS.org
//

import { Event } from '@dxos/async';
import {
  type CellAddress,
  type CellRange,
  type CellScalarValue,
  type ComputeGraph,
  type ComputeNode,
  type ComputeNodeEvent,
  DetailedCellError,
  type SimpleCellAddress,
  type SimpleCellRange,
  type SimpleDate,
  type SimpleDateTime,
  addressFromA1Notation,
  addressToA1Notation,
  createSheetName,
  isFormula,
  isPending,
} from '@dxos/compute-hyperformula';
import { Resource } from '@dxos/context';
import { Obj } from '@dxos/echo';
import { Format, TypeEnum } from '@dxos/echo/Format';
import { assertArgument, invariant } from '@dxos/invariant';
import { PublicKey } from '@dxos/keys';
import { log } from '@dxos/log';

import { Sheet, SheetCapabilities, SheetUtil } from '#types';

// TODO(burdon): Move to compute.
// Map sheet types to system types.
// https://hyperformula.handsontable.com/guide/types-of-values.html
//  - https://github.com/handsontable/hyperformula/blob/master/src/Cell.ts (CellValueType)
//  - https://github.com/handsontable/hyperformula/blob/master/src/interpreter/InterpreterValue.ts (NumberType)
const typeMap: Record<string, { type: TypeEnum; format?: Format.TypeFormat }> = {
  BOOLEAN: { type: TypeEnum.Boolean },
  NUMBER_RAW: { type: TypeEnum.Number },
  NUMBER_PERCENT: { type: TypeEnum.Number, format: Format.TypeFormat.Percent },
  NUMBER_CURRENCY: { type: TypeEnum.Number, format: Format.TypeFormat.Currency },
  NUMBER_DATETIME: { type: TypeEnum.String, format: Format.TypeFormat.DateTime },
  NUMBER_DATE: { type: TypeEnum.String, format: Format.TypeFormat.Date },
  NUMBER_TIME: { type: TypeEnum.String, format: Format.TypeFormat.Time },
};

const getTopLeft = (range: CellRange): CellAddress => {
  const to = range.to ?? range.from;
  return { row: Math.min(range.from.row, to.row), col: Math.min(range.from.col, to.col) };
};

const toSimpleCellAddress = (sheet: number, cell: CellAddress): SimpleCellAddress => ({
  sheet,
  row: cell.row,
  col: cell.col,
});

const toModelRange = (sheet: number, range: CellRange): SimpleCellRange => ({
  start: toSimpleCellAddress(sheet, range.from),
  end: toSimpleCellAddress(sheet, range.to ?? range.from),
});

export type SheetModelOptions = {
  readonly?: boolean;
};

/** A cell reference in a stored formula: its column's id and its row's id. */
const CELL_INDEX = /([a-zA-Z0-9]+)@([a-zA-Z0-9]+)/g;

/** An A1 reference with a `$`, which a stored formula keeps as written since it does not follow its cell. */
const A1_ABSOLUTE = /\$[A-Za-z]+\$?[0-9]+|[A-Za-z]+\$[0-9]+/;

/**
 * The range a model last cut or copied. The engine holds one clipboard for every sheet of the graph, so a paste in one
 * model takes what another cut or copied. Cut cells stay stored until the paste moves them, so a cut that the engine
 * aborts (on any later write, which empties its clipboard) loses nothing.
 */
type Clipboard = { model: SheetModel; range: CellRange; cut: boolean };

const clipboards = new WeakMap<ComputeGraph, Clipboard>();

/** The ids `after` adds at the end of `before`; `undefined` where it changes or removes any of `before`'s. */
const appended = (before: readonly string[], after: readonly string[]): string[] | undefined =>
  after.length >= before.length && before.every((id, index) => after[index] === id)
    ? after.slice(before.length)
    : undefined;

/**
 * Spreadsheet data model.
 *
 * [ComputeGraphContext] > [SheetContext]:[SheetModel] > [Sheet.Root]
 */
// TODO(burdon): Factor out commonality with ComputeNode. Factor out HF.
export class SheetModel extends Resource {
  public readonly id = `model-${PublicKey.random().truncate()}`;

  // Wraps compute node.
  public readonly update = new Event<ComputeNodeEvent>();

  private _node?: ComputeNode;

  /** The sheet's cell values as of the last sync, keyed by cell index, so a sync acts only on what changed since. */
  private _synced: Record<string, unknown> = {};

  /** The sheet's columns and rows as of the last sync; the engine's cells are placed by them. */
  private _axes: { columns: string[]; rows: string[] } = { columns: [], rows: [] };

  /**
   * The value this model last stored in each cell it wrote (`undefined` for a cell it deleted), keyed by cell index.
   * The engine already holds those cells in its own form, so the sync leaves them to it.
   */
  private readonly _ownWrites = new Map<string, unknown>();

  constructor(
    private readonly _graph: ComputeGraph,
    private readonly _sheet: Sheet.Sheet,
    private readonly _options: SheetModelOptions = {},
  ) {
    super();
  }

  get graph() {
    return this._graph;
  }

  get sheet() {
    return this._sheet;
  }

  get readonly() {
    return this._options.readonly;
  }

  get bounds() {
    return {
      rows: this._sheet.rows.length,
      columns: this._sheet.columns.length,
    };
  }

  /**
   * Initialize sheet and engine.
   */
  protected override async _open(): Promise<void> {
    log('SheetUtil.initialize', { id: this.id });
    Obj.update(this._sheet, (obj) => {
      SheetUtil.initialize(obj);
    });

    this._ctx.onDispose(
      this._graph.update.on((event) => {
        if (event.type === 'functionsUpdated') {
          this.reset();
        }
      }),
    );

    // TODO(burdon): SheetModel should extend ComputeNode and be constructed via the graph.
    this._node = this._graph.getOrCreateNode(
      createSheetName({ type: Obj.getTypename(this._sheet)!, id: this._sheet.id }),
    );
    await this._node.open();

    // Listen for model updates (e.g., async calculations).
    const unsubscribe = this._node.update.on((event) => this.update.emit(event));
    this._ctx.onDispose(unsubscribe);

    this.reset();

    // Cells written to the sheet outside this model (an operation, a script, a peer) reach the engine too.
    this._ctx.onDispose(Obj.subscribe(this._sheet, () => this._syncCells()));
  }

  /**
   * Writes into the engine each cell that another writer stored or deleted since the last sync. Cells the model wrote
   * itself are already in the engine, in its form, and cells the sheet never stored are left as the engine has them.
   */
  private _syncCells(): void {
    invariant(this._node);
    const { hf } = this._node.graph;
    const sheetId = this._node.sheetId;
    // Rows and columns added at the end move no cell, but a formula that refers to one of them was loaded with a broken
    // reference, so it is sent again. Any other change moves cells, which only a reload places.
    const columns = appended(this._axes.columns, this._sheet.columns);
    const rows = appended(this._axes.rows, this._sheet.rows);
    if (columns === undefined || rows === undefined) {
      this.reset();
      return;
    }
    const added = new Set([...columns, ...rows]);
    this._axes = this._axesNow();
    const current = this._placedValues();
    const refers = new Set(
      added.size === 0
        ? []
        : Object.entries(current)
            .filter(
              ([, value]) =>
                isFormula(value) &&
                [...value.matchAll(CELL_INDEX)].some(([, column, row]) => added.has(column) || added.has(row)),
            )
            .map(([key]) => key),
    );
    for (const key of new Set([...Object.keys(this._synced), ...Object.keys(current)])) {
      const value = current[key];
      if (value === this._synced[key] && !refers.has(key)) {
        continue;
      }
      const own = this._ownWrites.has(key) && this._ownWrites.get(key) === value && !refers.has(key);
      this._ownWrites.delete(key);
      const { col, row } = SheetUtil.addressFromIndex(this._sheet, key);
      if (own || col < 0 || row < 0) {
        continue;
      }
      // A formula whose function binding is not loaded yet shows empty, as in `reset()`, which loading it brings.
      const native = value === undefined ? null : (this._toNative(value as CellScalarValue) ?? '');
      const address = { sheet: sheetId, row, col };
      if (hf.getCellSerialized(address) !== native) {
        hf.setCellContents(address, native);
      }
    }
    this._synced = current;
  }

  /**
   * The stored value of each cell whose row and column are in the sheet, the cells the engine holds. A cell left out
   * here reaches the engine as a new cell once its row or column returns.
   */
  private _placedValues(): Record<string, unknown> {
    const columns = new Set(this._sheet.columns);
    const rows = new Set(this._sheet.rows);
    return Object.fromEntries(
      Object.entries(this._sheet.cells)
        .filter(([key]) => {
          const [column, row] = key.split('@');
          return columns.has(column) && rows.has(row);
        })
        .map(([key, { value }]) => [key, value]),
    );
  }

  private _axesNow(): { columns: string[]; rows: string[] } {
    return { columns: [...this._sheet.columns], rows: [...this._sheet.rows] };
  }

  /** A stored cell value as the engine holds it; `undefined` for a formula whose function binding is not loaded yet. */
  private _toNative(value: CellScalarValue): CellScalarValue | undefined {
    if (!isFormula(value)) {
      return value;
    }
    const binding = this._graph.mapFunctionBindingFromId(SheetUtil.mapFormulaIndicesToRefs(this._sheet, value));
    return binding ? this._graph.mapFormulaToNative(binding) : undefined;
  }

  /**
   * Update engine.
   * NOTE: This resets the undo history.
   * @deprecated
   */
  reset(): void {
    invariant(this._node);
    this._ownWrites.clear();
    this._synced = this._placedValues();
    this._axes = this._axesNow();
    this._node.graph.hf.clearSheet(this._node.sheetId);
    Object.entries(this._sheet.cells).forEach(([key, { value }]) => {
      invariant(this._node);
      const { col, row } = SheetUtil.addressFromIndex(this._sheet, key);
      // A key whose row or column is not in the sheet has no place in the grid.
      if (col < 0 || row < 0) {
        return;
      }
      if (isFormula(value)) {
        const binding = this._graph.mapFunctionBindingFromId(SheetUtil.mapFormulaIndicesToRefs(this._sheet, value));
        if (binding) {
          value = this._graph.mapFormulaToNative(binding);
        } else {
          // If binding is not found, render the cell as empty.
          // This prevents the cell from momentarily rendering an error while the binding is being loaded.
          value = '';
        }
      }

      this._node.graph.hf.setCellContents({ sheet: this._node.sheetId, row, col }, value);
    });
  }

  insertRows(i: number, n = 1): string[] {
    let idx: string[] = [];
    Obj.update(this._sheet, (obj) => {
      idx = SheetUtil.insertIndices(obj.rows, i, n, SheetUtil.MAX_ROWS);
    });
    this.reset();
    return idx;
  }

  insertColumns(i: number, n = 1): string[] {
    let idx: string[] = [];
    Obj.update(this._sheet, (obj) => {
      idx = SheetUtil.insertIndices(obj.columns, i, n, SheetUtil.MAX_COLS);
    });
    this.reset();
    return idx;
  }

  dropRow(rowIndex: string): SheetCapabilities.SheetAction.RestoreAxis {
    const range = {
      from: SheetUtil.addressFromIndex(this._sheet, `${this._sheet.columns[0]}@${rowIndex}`),
      to: SheetUtil.addressFromIndex(this._sheet, `${this._sheet.columns[this._sheet.columns.length - 1]}@${rowIndex}`),
    };
    const values = this.getCellValues(range).flat();
    const index = this._sheet.rows.indexOf(rowIndex);
    this.clear(range);
    Obj.update(this._sheet, (obj) => {
      obj.rows.splice(index, 1);
      delete obj.rowMeta[rowIndex];
    });
    this.reset();
    return { axis: 'row', index, axisIndex: rowIndex, axisMeta: this._sheet.rowMeta[rowIndex], values };
  }

  dropColumn(colIndex: string): SheetCapabilities.SheetAction.RestoreAxis {
    const range = {
      from: SheetUtil.addressFromIndex(this._sheet, `${colIndex}@${this._sheet.rows[0]}`),
      to: SheetUtil.addressFromIndex(this._sheet, `${colIndex}@${this._sheet.rows[this._sheet.rows.length - 1]}`),
    };
    const values = this.getCellValues(range).flat();
    const index = this._sheet.columns.indexOf(colIndex);
    this.clear(range);
    Obj.update(this._sheet, (obj) => {
      obj.columns.splice(index, 1);
      delete obj.columnMeta[colIndex];
    });
    this.reset();
    return { axis: 'col', index, axisIndex: colIndex, axisMeta: this._sheet.rowMeta[colIndex], values };
  }

  restoreRow({ index, axisIndex, axisMeta, values }: SheetCapabilities.SheetAction.RestoreAxis): void {
    Obj.update(this._sheet, (obj) => {
      obj.rows.splice(index, 0, axisIndex);
      values.forEach((value, col) => {
        if (value) {
          obj.cells[`${obj.columns[col]}@${axisIndex}`] = { value };
        }
      });

      if (axisMeta) {
        obj.rowMeta[axisIndex] = axisMeta;
      }
    });
    this.reset();
  }

  restoreColumn({ index, axisIndex, axisMeta, values }: SheetCapabilities.SheetAction.RestoreAxis): void {
    Obj.update(this._sheet, (obj) => {
      obj.columns.splice(index, 0, axisIndex);
      values.forEach((value, row) => {
        if (value) {
          obj.cells[`${axisIndex}@${obj.rows[row]}`] = { value };
        }
      });

      if (axisMeta) {
        obj.columnMeta[axisIndex] = axisMeta;
      }
    });
    this.reset();
  }

  //
  // Undoable actions.
  // TODO(burdon): Group undoable methods; consistently update hf/sheet.
  //

  /**
   * Clear range of values.
   */
  clear(range: CellRange): void {
    invariant(this._node);
    const topLeft = getTopLeft(range);
    const values = this._iterRange(range, () => null);
    this._node.graph.hf.setCellContents(toSimpleCellAddress(this._node.sheetId, topLeft), values);
    Obj.update(this._sheet, (obj) => {
      this._iterRange(range, (cell) => {
        const idx = SheetUtil.addressToIndex(this._sheet, cell);
        this._ownWrites.set(idx, undefined);
        delete obj.cells[idx];
      });
    });
  }

  cut(range: CellRange): void {
    invariant(this._node);
    this._node.graph.hf.cut(toModelRange(this._node.sheetId, range));
    clipboards.set(this._graph, { model: this, range, cut: true });
  }

  copy(range: CellRange): void {
    invariant(this._node);
    this._node.graph.hf.copy(toModelRange(this._node.sheetId, range));
    clipboards.set(this._graph, { model: this, range, cut: false });
  }

  paste(cell: CellAddress): void {
    invariant(this._node);
    const clipboard = clipboards.get(this._graph);
    if (!clipboard || this._node.graph.hf.isClipboardEmpty()) {
      return;
    }
    this._node.graph.hf.paste(toSimpleCellAddress(this._node.sheetId, cell));
    const { model: source, range, cut } = clipboard;
    const { from, to = from } = range;
    const pasted = {
      from: cell,
      to: { row: cell.row + Math.abs(to.row - from.row), col: cell.col + Math.abs(to.col - from.col) },
    };
    if (!cut) {
      Obj.update(this._sheet, (obj) => this._storeFromEngine(obj, pasted));
      return;
    }
    clipboards.delete(this._graph);
    if (source._sheet === this._sheet) {
      this._moveStored(range, cell);
      return;
    }
    // A cut from another sheet: its cells leave that sheet and land here as the engine moved them.
    Obj.update(source._sheet, (obj) => {
      const cutIds = source._indices(range);
      for (const idx of cutIds) {
        source._ownWrites.set(idx, undefined);
        delete obj.cells[idx];
      }
      source._rewriteReferrers(obj, new Set(cutIds));
    });
    Obj.update(this._sheet, (obj) => {
      this._storeFromEngine(obj, pasted);
      this._rewriteReferrers(obj, new Set(this._indices(pasted)));
    });
  }

  /** Stores each cell of `range` as the engine holds it: pasted formulas come with their references shifted. */
  private _storeFromEngine(obj: Obj.Mutable<Sheet.Sheet>, range: CellRange): void {
    this._iterRange(range, (cell) => {
      if (cell.row >= this._sheet.rows.length || cell.col >= this._sheet.columns.length) {
        return;
      }
      const idx = SheetUtil.addressToIndex(this._sheet, cell);
      const value = this._storedValue(cell);
      this._ownWrites.set(idx, value ?? undefined);
      if (value === null) {
        delete obj.cells[idx];
      } else {
        obj.cells[idx] = { value };
      }
    });
  }

  /** A cell's content in the engine, in the form the sheet stores it; `null` for an empty cell. */
  private _storedValue(cell: CellAddress): CellScalarValue {
    invariant(this._node);
    const native = this._node.graph.hf.getCellSerialized(toSimpleCellAddress(this._node.sheetId, cell));
    if (isFormula(native)) {
      return this._graph.mapFunctionBindingToId(
        SheetUtil.mapFormulaRefsToIndices(this._sheet, this._graph.mapFormulaFromNative(native)),
      );
    }
    return typeof native === 'string' || typeof native === 'number' || typeof native === 'boolean' ? native : null;
  }

  /** The cell indices of `range` that are in the sheet. */
  private _indices(range: CellRange): string[] {
    const indices: string[] = [];
    this._iterRange(range, (cell) => {
      if (cell.row < this._sheet.rows.length && cell.col < this._sheet.columns.length) {
        indices.push(SheetUtil.addressToIndex(this._sheet, cell));
      }
    });
    return indices;
  }

  /** Moves the stored cells of a cut range to the range starting at `to`, as the engine's paste moved them. */
  private _moveStored(range: CellRange, to: CellAddress): void {
    const from = getTopLeft(range);
    const moved: { source: string; target: string; value: CellScalarValue }[] = [];
    this._iterRange(range, (cell) => {
      const source = SheetUtil.addressToIndex(this._sheet, cell);
      const target = SheetUtil.addressToIndex(this._sheet, {
        row: to.row + cell.row - from.row,
        col: to.col + cell.col - from.col,
      });
      moved.push({ source, target, value: this._sheet.cells[source]?.value });
    });
    Obj.update(this._sheet, (obj) => {
      for (const { source } of moved) {
        this._ownWrites.set(source, undefined);
        delete obj.cells[source];
      }
      for (const { target, value } of moved) {
        if (value !== undefined && value !== null) {
          this._ownWrites.set(target, value);
          obj.cells[target] = { value };
        }
      }
      this._rewriteReferrers(obj, new Set(moved.flatMap(({ source, target }) => [source, target])));
    });
  }

  /**
   * Stores the engine's rewrite of each formula that a cut-paste may have changed: those that refer to a cut cell or to
   * a cell the paste overwrote, and those with an absolute reference, which the stored form keeps as written.
   */
  private _rewriteReferrers(obj: Obj.Mutable<Sheet.Sheet>, touched: Set<string>): void {
    for (const [idx, { value }] of Object.entries(obj.cells)) {
      if (
        !isFormula(value) ||
        !(A1_ABSOLUTE.test(value) || [...value.matchAll(CELL_INDEX)].some(([ref]) => touched.has(ref)))
      ) {
        continue;
      }
      const cell = SheetUtil.addressFromIndex(this._sheet, idx);
      // A formula whose function binding is not loaded yet is empty in the engine, so it stays as stored.
      const rewritten = cell.col < 0 || cell.row < 0 ? undefined : this._storedValue(cell);
      if (isFormula(rewritten) && rewritten !== value) {
        this._ownWrites.set(idx, rewritten);
        obj.cells[idx] = { value: rewritten };
      }
    }
  }

  // TODO(burdon): Display undo/redo state.
  undo(): void {
    invariant(this._node);
    if (this._node.graph.hf.isThereSomethingToUndo()) {
      this._node.graph.hf.undo();
      // this.update.emit();
    }
  }

  redo(): void {
    invariant(this._node);
    if (this._node.graph.hf.isThereSomethingToRedo()) {
      this._node.graph.hf.redo();
      // this.update.emit();
    }
  }

  /**
   * Get value from sheet.
   */
  getCellValue(cell: CellAddress): CellScalarValue {
    const idx = SheetUtil.addressToIndex(this._sheet, cell);
    return this._sheet.cells[idx]?.value ?? null;
  }

  /**
   * Get value as a string for editing.
   */
  getCellText(cell: CellAddress): string | undefined {
    const value = this.getCellValue(cell);
    if (value == null) {
      return undefined;
    }

    if (isFormula(value)) {
      return this._graph.mapFunctionBindingFromId(SheetUtil.mapFormulaIndicesToRefs(this._sheet, value));
    } else {
      return String(value);
    }
  }

  /**
   * Get array of raw values from sheet.
   */
  getCellValues(range: CellRange): CellScalarValue[][] {
    return this._iterRange(range, (cell) => this.getCellValue(cell));
  }

  /**
   * Get array of computed values from the engine.
   */
  getValues(range: CellRange): CellScalarValue[][] {
    return this._iterRange(range, (cell) => this.getValue(cell));
  }

  /**
   * Gets the regular or computed value from the engine.
   */
  getValue(cell: CellAddress): CellScalarValue {
    // Applies rounding and post-processing.
    invariant(this._node);
    const address = toSimpleCellAddress(this._node.sheetId, cell);
    const value = this._node.graph.hf.getCellValue(address);
    if (isPending(value)) {
      return null;
    }
    if (value instanceof DetailedCellError) {
      // TODO(wittjosiah): Error details should be shown in cell `title`.
      log.warn('cell error', { cell, error: value });
      return value.toString();
    }

    return value;
  }

  /**
   * Whether the cell waits on a function call's first result.
   */
  isPending(cell: CellAddress): boolean {
    invariant(this._node);
    return isPending(this._node.graph.hf.getCellValue(toSimpleCellAddress(this._node.sheetId, cell)));
  }

  /**
   * Get value type.
   */
  getValueDescription(cell: CellAddress): { type: TypeEnum; format?: Format.TypeFormat } | undefined {
    invariant(this._node);
    const addr = toSimpleCellAddress(this._node.sheetId, cell);
    const type = this._node.graph.hf.getCellValueDetailedType(addr);
    return typeMap[type];
  }

  /**
   * Sets the value, updating the sheet and engine.
   */
  setValue(cell: CellAddress, value: CellScalarValue): void {
    invariant(this._node);
    if (this._options.readonly) {
      throw new SheetUtil.ReadonlyException();
    }
    // Reallocate if > current bounds.
    let refresh = false;
    if (cell.row >= this._sheet.rows.length) {
      Obj.update(this._sheet, (obj) => {
        SheetUtil.insertIndices(obj.rows, cell.row, 1, SheetUtil.MAX_ROWS);
      });
      refresh = true;
    }
    if (cell.col >= this._sheet.columns.length) {
      Obj.update(this._sheet, (obj) => {
        SheetUtil.insertIndices(obj.columns, cell.col, 1, SheetUtil.MAX_COLS);
      });
      refresh = true;
    }

    if (refresh) {
      // TODO(burdon): Remove.
      this.reset();
    }

    // Insert into engine.
    this._node.graph.hf.setCellContents({ sheet: this._node.sheetId, row: cell.row, col: cell.col }, [
      [isFormula(value) ? this._graph.mapFormulaToNative(value) : value],
    ]);

    // Insert into sheet.
    const idx = SheetUtil.addressToIndex(this._sheet, cell);
    if (value === undefined || value === null) {
      this._ownWrites.set(idx, undefined);
      Obj.update(this._sheet, (obj) => {
        delete obj.cells[idx];
      });
    } else {
      if (isFormula(value)) {
        value = this._graph.mapFunctionBindingToId(SheetUtil.mapFormulaRefsToIndices(this._sheet, value));
      }

      this._ownWrites.set(idx, value);
      Obj.update(this._sheet, (obj) => {
        obj.cells[idx] = { value };
      });
    }
  }

  /**
   * Sets values from a simple map.
   */
  setValues(values: Record<string, Sheet.CellValue>): void {
    Object.entries(values).forEach(([key, { value }]) => {
      this.setValue(addressFromA1Notation(key), value);
    });
  }

  /**
   * Iterate range.
   */
  private _iterRange(range: CellRange, cb: (cell: CellAddress) => CellScalarValue | void): CellScalarValue[][] {
    const to = range.to ?? range.from;
    const rowRange = [Math.min(range.from.row, to.row), Math.max(range.from.row, to.row)];
    const columnRange = [Math.min(range.from.col, to.col), Math.max(range.from.col, to.col)];
    const rows: CellScalarValue[][] = [];
    for (let row = rowRange[0]; row <= rowRange[1]; row++) {
      const rowCells: CellScalarValue[] = [];
      for (let column = columnRange[0]; column <= columnRange[1]; column++) {
        const value = cb({ row, col: column });
        if (value !== undefined) {
          rowCells.push(value);
        }
      }

      rows.push(rowCells);
    }

    return rows;
  }

  // TODO(burdon): Delete index.
  private _deleteIndices(indices: string[], i: number, n: number): void {
    throw new Error('Not implemented');
  }

  // TODO(burdon): Move. Cannot use fractional without changing. Switch back to using unique IDs?
  private _moveIndices(indices: string[], i: number, j: number, n: number): void {
    throw new Error('Not implemented');
  }

  /**
   * Map from indices to A1 notation.
   */
  mapFormulaIndicesToRefs(formula: string): string {
    assertArgument(isFormula(formula), 'formula');
    return formula.replace(/([a-zA-Z0-9]+)@([a-zA-Z0-9]+)/g, (idx) => {
      return addressToA1Notation(SheetUtil.addressFromIndex(this._sheet, idx));
    });
  }

  //
  // Values
  //

  /**
   * https://hyperformula.handsontable.com/guide/date-and-time-handling.html#example
   * https://hyperformula.handsontable.com/api/interfaces/configparams.html#nulldate
   * NOTE: TODAY() is number of FULL days since nullDate. It will typically be -1 days from NOW().
   */
  toLocalDate(num: number): Date {
    const { year, month, day, hours, minutes, seconds } = this.toDateTime(num);
    return new Date(year, month - 1, day, hours, minutes, seconds);
  }

  toDateTime(num: number): SimpleDateTime {
    invariant(this._node);
    return this._node.graph.hf.numberToDateTime(num) as SimpleDateTime;
  }

  toDate(num: number): SimpleDate {
    invariant(this._node);
    return this._node.graph.hf.numberToDate(num) as SimpleDate;
  }

  toTime(num: number): SimpleDate {
    invariant(this._node);
    return this._node.graph.hf.numberToTime(num) as SimpleDate;
  }
}
