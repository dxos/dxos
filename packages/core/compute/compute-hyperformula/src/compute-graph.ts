//
// Copyright 2024 DXOS.org
//

import { Event } from '@dxos/async';
import { type Space } from '@dxos/client/echo';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Resource } from '@dxos/context';
import { Filter, Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { PublicKey } from '@dxos/keys';
import { log } from '@dxos/log';
import { isNonNullable } from '@dxos/util';
import type { Listeners } from '@dxos/vendor-hyperformula';
import { ExportedCellChange, type HyperFormula } from '@dxos/vendor-hyperformula';

import type { SpaceComputeRuntime } from './compute-graph-registry.ts';
import { ComputeNode } from './compute-node.ts';
import {
  EDGE_FUNCTION_NAME,
  FunctionContext,
  type FunctionContextOptions,
  type FunctionDefinition,
  defaultFunctions,
} from './functions/index.ts';

// TODO(burdon): Factor out compute-graph.

// TODO(burdon): Factory.
// export type ComputeNodeGenerator = <T>(obj: T) => ComputeNode;

type ObjectRef = { type: string; id: string };

/**
 * Marker for sheets that are managed by an ECHO object.
 * Sheet ID: `org.dxos.type.sheet-type@1234`
 */
export const createSheetName = ({ type, id }: ObjectRef) => `${type}@${id}`;
export const parseSheetName = (name: string): Partial<ObjectRef> => {
  const [type, id] = name.split('@');
  return id ? { type, id } : { id: type };
};

export type ComputeGraphEvent = 'functionsUpdated' | 'valuesUpdated';

/** An object a formula calls by its `binding`: a `Script`, or a deployed function's record. */
export type NamedFunction = Operation.PersistentOperation | Script.Script;

/** A string literal or a quoted sheet name, inside which no text is a call. */
const QUOTED = /("(?:[^"]|"")*"|'(?:[^']|'')*')/;

/** Each call's name and opening paren, with the closing paren when it takes no arguments. */
const CALL = /(?<![\w./])(\w+)\((\s*\))?/g;

/** A stored call's object URI and opening paren. */
const STORED_CALL = /echo:\/\/([^/(]+)\/([a-zA-Z0-9]+)\(/g;

/**
 * Rewrites each call outside string literals and quoted sheet names, nested ones included.
 * `replace` answers the text that stands for the call's name and parens, or `undefined` to leave the call as written.
 */
const replaceCalls = (formula: string, replace: (name: string, empty: boolean) => string | undefined): string =>
  formula
    .split(QUOTED)
    .map((part, index) =>
      // `split` with a capturing group puts the quoted parts at the odd indices.
      index % 2 === 1 ? part : part.replace(CALL, (match, name, empty) => replace(name, empty !== undefined) ?? match),
    )
    .join('');

/**
 * Per-space compute and dependency graph.
 * Consists of multiple ComputeNode (corresponding to a HyperFormula sheet).
 * Manages the set of custom functions.
 * HyperFormula manages the dependency graph.
 */
export class ComputeGraph extends Resource {
  public readonly id = `graph-${PublicKey.random().truncate()}`;

  // Map of nodes indexed by sheet number.
  private readonly _nodes = new Map<number, ComputeNode>();

  // Objects a formula can call by name, indexed by binding.
  private _functions = new Map<string, NamedFunction>();

  public readonly update = new Event<{ type: ComputeGraphEvent }>();

  // The context is passed to all functions.
  public readonly context: FunctionContext;

  constructor(
    private readonly _hf: HyperFormula,
    private readonly _runtime: SpaceComputeRuntime,
    private readonly _space?: Space,
    private readonly _options?: Partial<FunctionContextOptions>,
  ) {
    super();

    this.context = new FunctionContext(this._hf, this._runtime, this._space, {
      ...this._options,
      onUpdate: (update) => {
        this._options?.onUpdate?.(update);
        this.update.emit({ type: 'valuesUpdated' });
      },
    });
    this._hf.updateConfig({ context: this.context });

    // TODO(burdon): If debounce then aggregate changes.
    const onValuesUpdate: Listeners['valuesUpdated'] = (changes) => {
      for (const change of changes) {
        if (change instanceof ExportedCellChange) {
          const { sheet } = change;
          const node = this._nodes.get(sheet);
          if (node) {
            node.update.emit({ type: 'valuesUpdated', change });
          }
        }
      }
    };

    this._hf.on('valuesUpdated', onValuesUpdate);
    this._ctx.onDispose(() => this._hf.off('valuesUpdated', onValuesUpdate));
  }

  get hf() {
    return this._hf;
  }

  getFunctions(
    { standard, echo }: { standard?: boolean; echo?: boolean } = {
      standard: true,
      echo: true,
    },
  ): FunctionDefinition[] {
    return [
      ...(standard
        ? this._hf
            .getRegisteredFunctionNames()
            .map((name) => defaultFunctions.find((fn) => fn.name === name) ?? { name })
        : []),
      ...(echo ? [...this._functions.keys()].map((name) => ({ name })) : []),
    ];
  }

  /**
   * Get or create cell representing a sheet.
   */
  // TODO(burdon): Async (open node).
  //  The graph should be an extensible factory that plugins extend with model constructors.
  //  This would enable on-the-fly instantiation of new models when then are referenced.
  //  E.g., Cross-object reference would be stored as "EntityId!A1"
  //  The graph would then load the object and create a ComputeNode (model) of the appropriate type.
  getOrCreateNode(name: string): ComputeNode {
    invariant(name.length);
    if (!this._hf.doesSheetExist(name)) {
      log('created node', { space: this._space?.id, sheet: name });
      this._hf.addSheet(name);
    }

    const sheetId = this._hf.getSheetId(name);
    invariant(sheetId !== undefined);

    const node = new ComputeNode(this, sheetId);
    this._nodes.set(sheetId, node);
    return node;
  }

  /**
   * Map bound value to custom function invocation.
   * E.g., "HELLO(...args)" => "DX("HELLO", ...args)".
   */
  mapFormulaToNative(formula: string): string {
    const mapped = formula
      //
      // Map cross-sheet references by name onto sheet stored by ECHO object/model.
      // Example: "Test Sheet"!A0 => "org.dxos.type.sheet-type@1234"!A0
      // https://hyperformula.handsontable.com/guide/cell-references.html#cell-references
      //
      .replace(/['"]?([ \w]+)['"]?!/, (_match, name) => {
        if (name) {
          // TODO(burdon): Cache map.
          const objects = this._hf
            .getSheetNames()
            .map((name) => {
              const { type, id } = parseSheetName(name);
              return type && id ? this._space?.db.query(Filter.id(id)).runSync()[0] : undefined;
            })
            .filter(isNonNullable);

          for (const obj of objects) {
            if (obj.name === name) {
              const type = Obj.getTypename(obj)!;
              // NOTE: Names must be single quoted.
              return `'${createSheetName({ type, id: obj.id })}'!`;
            }
          }
        }

        return `${name}!`;
      });

    // Map calls of named functions onto the native DX function, nested calls included.
    return replaceCalls(mapped, (name, empty) =>
      this.getFunction(name)
        ? empty
          ? `${EDGE_FUNCTION_NAME}("${name}")`
          : `${EDGE_FUNCTION_NAME}("${name}", `
        : undefined,
    );
  }

  /**
   * Inverse of `mapFormulaToNative`: a formula as the engine holds it, back in the form a user writes.
   * E.g., `DX("HELLO", A1)` => `HELLO(A1)`.
   */
  mapFormulaFromNative(formula: string): string {
    return formula
      .replace(/'([^']+)'!/g, (match, sheetName) => {
        const { type, id } = parseSheetName(sheetName);
        const obj = type && id ? this._space?.db.query(Filter.id(id)).runSync()[0] : undefined;
        return obj?.name ? `'${obj.name}'!` : match;
      })
      .replace(new RegExp(`${EDGE_FUNCTION_NAME}\\("(\\w+)"(?:\\s*,\\s*)?`, 'g'), (match, binding) =>
        this.getFunction(binding) ? `${binding}(` : match,
      );
  }

  /**
   * Map from binding to fully qualified ECHO URI (to store).
   * E.g., HELLO() => echo://spaceId/objectId()
   */
  mapFunctionBindingToId(formula: string): string {
    return replaceCalls(formula, (name, empty) => {
      const fn = this.getFunction(name);
      return fn ? `${Obj.getURI(fn)}(${empty ? ')' : ''}` : undefined;
    });
  }

  /**
   * Map from fully qualified ECHO URI to binding (from store).
   * E.g., echo://spaceId/objectId() => HELLO()
   * Answers `undefined` while any function the formula calls is not loaded.
   */
  mapFunctionBindingFromId(formula: string): string | undefined {
    let unknown = false;
    const binding = formula.replace(STORED_CALL, (_match, spaceId, objectId) => {
      const uri = `echo://${spaceId}/${objectId}`;
      const fn = [...this._functions.values()].find((fn) => Obj.getURI(fn) === uri);
      if (!fn?.binding) {
        unknown = true;
        return _match;
      }
      return `${fn.binding}(`;
    });

    return unknown ? undefined : binding;
  }

  /**
   * The object a formula calls by `name`; `undefined` for a built-in name, which a binding cannot shadow.
   */
  getFunction(name: string): NamedFunction | undefined {
    if (name === EDGE_FUNCTION_NAME || defaultFunctions.some((fn) => fn.name === name)) {
      return undefined;
    }
    return this._functions.get(name);
  }

  protected override async _open(): Promise<void> {
    if (this._space) {
      // A script is callable by name as soon as it has one; a deployed function's record by the name it was given.
      const scripts = this._space.db.query(Filter.type(Script.Script));
      const deployed = this._space.db.query(Filter.type(Operation.PersistentOperation));
      const update = () => {
        // A script wins over a deployed record of the same name: it runs in the app, with no deploy step.
        const functions: NamedFunction[] = [...deployed.results, ...scripts.results];
        this._functions = new Map(functions.flatMap((fn) => (fn.binding ? [[fn.binding, fn] as const] : [])));
        this.update.emit({ type: 'functionsUpdated' });
      };

      // A query's results are readable only once it has a subscriber, so both subscribe before the first read.
      this._ctx.onDispose(scripts.subscribe(update));
      this._ctx.onDispose(deployed.subscribe(update));
      update();
    }
  }

  protected override async _close(): Promise<void> {
    for (const node of this._nodes.values()) {
      await node.close();
    }
  }
}
