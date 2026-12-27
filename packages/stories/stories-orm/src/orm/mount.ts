//
// Copyright 2026 DXOS.org
//

import { Event } from '@dxos/async';
import { type Context } from '@dxos/context';
import { type Obj } from '@dxos/echo';
import { type EchoDatabase, type LoadBackend, type RemoteQuerySource, type SourceEntry } from '@dxos/echo-client';
import { type QueryAST } from '@dxos/echo-protocol';
import { type AnyProperties } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID } from '@dxos/keys';

import { type Projection, type QueryRun } from './projection.ts';

export type MountOptions = {
  /** Called with each answer, for showing what the mount ran. */
  onRun?: (run: QueryRun<Obj.Unknown>) => void;
};

const toEntries = (objects: Obj.Unknown[]): SourceEntry[] =>
  objects.map((object) => ({ id: object.id, result: object, resolution: { source: 'remote', time: 0 } }));

/** Answers the queries of one engine from a mount's foreign tables. */
class MountQuerySource implements RemoteQuerySource {
  readonly changed = new Event<void>();
  readonly kind = 'remote';

  #open = false;
  #query?: QueryAST.Query = undefined;
  #entries: SourceEntry[] = [];
  #answers = 0;
  #failed = false;
  /** Discards the answer to a query the engine has since replaced. */
  #generation = 0;

  constructor(
    private readonly _projection: Projection,
    private readonly _options: MountOptions,
  ) {}

  isServing(): boolean {
    return this.#open && this.#query !== undefined && this._projection.serves(this.#query);
  }

  answers(): number {
    return this.#answers;
  }

  isFailed(): boolean {
    return this.#failed;
  }

  isTruncated(): boolean {
    return false;
  }

  isPending(): boolean {
    return this.isServing() && this.#answers === 0 && !this.#failed;
  }

  open(): void {
    this.#open = true;
  }

  close(): void {
    this.#open = false;
    this.#reset(undefined);
  }

  getResults(): SourceEntry[] {
    return this.isServing() ? this.#entries : [];
  }

  async run(_ctx: Context, query: QueryAST.Query): Promise<SourceEntry[]> {
    if (!this._projection.serves(query)) {
      return [];
    }
    const result = await EffectEx.runPromise(this._projection.runAst(query));
    this._options.onRun?.(result);
    return toEntries(result.objects);
  }

  update(query: QueryAST.Query): void {
    this.#reset(query);
    if (!this.isServing()) {
      return;
    }
    const generation = this.#generation;
    void EffectEx.runPromise(this._projection.runAst(query)).then(
      (result) => {
        if (generation !== this.#generation) {
          return;
        }
        this.#entries = toEntries(result.objects);
        this.#answers++;
        this._options.onRun?.(result);
        this.changed.emit();
      },
      () => {
        if (generation !== this.#generation) {
          return;
        }
        this.#failed = true;
        this.changed.emit();
      },
    );
  }

  #reset(query: QueryAST.Query | undefined): void {
    this.#generation++;
    this.#query = query;
    this.#entries = [];
    this.#answers = 0;
    this.#failed = false;
  }
}

/** Resolves a ref to a mapped row once the space's own database has not found the id. */
const makeLoadBackend = (projection: Projection): LoadBackend => {
  const idOf = (uri: Parameters<LoadBackend['probe']>[0]) => {
    const eid = EID.tryParse(uri);
    return eid ? EID.getEntityId(eid) : undefined;
  };
  return {
    probe: (uri) => {
      const id = idOf(uri);
      const object = id ? projection.cached(id) : undefined;
      return object ? { result: object as AnyProperties, strongDeps: [] } : undefined;
    },
    load: (uri, _source, set) => {
      const id = idOf(uri);
      if (!id) {
        set('unavailable', undefined);
        return () => {};
      }
      let cancelled = false;
      void EffectEx.runPromise(projection.load(id)).then(
        (object) => {
          if (cancelled) {
            return;
          }
          if (object) {
            set('ready', { result: object as AnyProperties, strongDeps: [] });
          } else {
            set('unavailable', undefined);
          }
        },
        () => !cancelled && set('unavailable', undefined),
      );
      return () => {
        cancelled = true;
      };
    },
  };
};

/**
 * Mounts a projection into a space's database, so `db.query` returns mapped rows beside replicated objects
 * and a ref to a mapped row resolves. Returns the function that unmounts it.
 */
export const mountProjection = (db: EchoDatabase, projection: Projection, options: MountOptions = {}): (() => void) => {
  const graph = db.graph;
  const provider = { create: () => new MountQuerySource(projection, options) };
  graph.registerQuerySourceProvider(provider);
  graph.registerFallbackLoadBackend(db.spaceId, makeLoadBackend(projection));
  return () => {
    graph.unregisterQuerySourceProvider(provider);
    graph.unregisterFallbackLoadBackend(db.spaceId);
  };
};
