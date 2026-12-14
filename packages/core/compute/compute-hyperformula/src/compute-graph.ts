//
// Copyright 2024 DXOS.org
//

import { Event } from '@dxos/async';
import { type Space } from '@dxos/client/echo';
import * as Operation from '@dxos/compute/Operation';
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

const UNKNOWN_BINDING = '__UNKNOWN__';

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

  // Cached function objects.
  private _remoteFunctions: Operation.PersistentOperation[] = [];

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
      ...(echo ? this._remoteFunctions.map((fn) => ({ name: fn.binding! })) : []),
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
    return (
      formula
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
        })

        //
        // Map remote function references (i.e., to remote DX function invocation).
        //
        .replace(/(\w+)\((.*)\)/g, (match, binding, args) => {
          const fn = this._remoteFunctions.find((fn) => fn.binding === binding);
          if (!fn) {
            return match;
          }

          if (args.trim() === '') {
            return `${EDGE_FUNCTION_NAME}("${binding}")`;
          } else {
            return `${EDGE_FUNCTION_NAME}("${binding}", ${args})`;
          }
        })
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
        this._remoteFunctions.some((fn) => fn.binding === binding) ? `${binding}(` : match,
      );
  }

  /**
   * Map from binding to fully qualified ECHO URI (to store).
   * E.g., HELLO() => echo://spaceId/objectId()
   */
  mapFunctionBindingToId(formula: string): string {
    return formula.replace(/(\w+)\((.*)\)/g, (match, binding, args) => {
      if (binding === EDGE_FUNCTION_NAME || defaultFunctions.find((fn) => fn.name === binding)) {
        return match;
      }

      const fn = this._remoteFunctions.find((fn) => fn.binding === binding);
      if (fn) {
        const uri = Obj.getURI(fn);
        return `${uri}(${args})`;
      } else {
        return match;
      }
    });
  }

  /**
   * Map from fully qualified ECHO URI to binding (from store).
   * E.g., echo://spaceId/objectId() => HELLO()
   */
  mapFunctionBindingFromId(formula: string): string | undefined {
    const replaceMatch = (uri: string, args: string) => {
      const fn = this._remoteFunctions.find((fn) => Obj.getURI(fn) === uri);
      if (fn?.binding) {
        return `${fn.binding}(${args})`;
      }
      return UNKNOWN_BINDING;
    };

    const binding = formula.replace(/echo:\/\/([^/(]+)\/([a-zA-Z0-9]+)\((.*)\)/g, (_match, spaceId, objectId, args) =>
      replaceMatch(`echo://${spaceId}/${objectId}`, args),
    );

    if (binding.startsWith(`=${UNKNOWN_BINDING}`)) {
      return undefined;
    } else {
      return binding;
    }
  }

  protected override async _open(): Promise<void> {
    if (this._space) {
      // Subscribe to remote function definitions.
      const query = this._space.db.query(Filter.type(Operation.PersistentOperation));
      const unsubscribe = query.subscribe(
        () => {
          this._remoteFunctions = query.results.filter((fn) => fn.binding);
          this.update.emit({ type: 'functionsUpdated' });
        },
        { fire: true },
      );

      this._ctx.onDispose(unsubscribe);
    }
  }

  protected override async _close(): Promise<void> {
    for (const node of this._nodes.values()) {
      await node.close();
    }
  }
}
