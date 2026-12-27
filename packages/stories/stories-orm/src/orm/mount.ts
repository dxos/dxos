//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';

import { Event } from '@dxos/async';
import { type Context } from '@dxos/context';
import { type Obj, type Query } from '@dxos/echo';
import { type EchoDatabase, type LoadBackend, type RemoteQuerySource, type SourceEntry } from '@dxos/echo-client';
import { type QueryAST } from '@dxos/echo-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID } from '@dxos/keys';

import { type PageRequest, type Projection, type QueryPage } from './projection.ts';

/** A mounted projection. */
export type MountedProjection = {
  /**
   * Reads one page of a query with no limit through `db.query`, which itself has no cursor.
   * Replicated objects all come with the first page, before the mapped rows.
   */
  runPage(query: Query.Query<Obj.Unknown>, request: PageRequest): Effect.Effect<QueryPage, PageError>;
};

/** `db.query` failed while it read a page. */
export class PageError extends Data.TaggedError('PageError')<{ message: string; cause?: unknown }> {}

/** The page `runPage` waits for: what the source is to ask, and then its answer. */
type PendingPage = { key: string; request: PageRequest; answer?: QueryPage };

/** Identifies a query across the scope `db.query` wraps it in. */
const keyOf = (query: QueryAST.Query): string => (query.type === 'from' ? keyOf(query.query) : JSON.stringify(query));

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
  #truncated = false;
  /** Discards the answer to a query the engine has since replaced. */
  #generation = 0;

  constructor(
    private readonly _projection: Projection,
    private readonly _pendingPage: () => PendingPage | undefined,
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
    return this.#truncated;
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
    const pending = this._pendingPage();
    if (pending?.key !== keyOf(query)) {
      const { objects } = await EffectEx.runPromise(this._projection.run(query));
      return toEntries(objects);
    }
    pending.answer = await EffectEx.runPromise(this._projection.run(query, pending.request));
    return toEntries(pending.answer.objects);
  }

  update(query: QueryAST.Query): void {
    this.#reset(query);
    if (!this.isServing()) {
      return;
    }
    const generation = this.#generation;
    void EffectEx.runPromise(this._projection.run(query)).then(
      ({ objects, sources }) => {
        if (generation !== this.#generation) {
          return;
        }
        this.#entries = toEntries(objects);
        this.#answers++;
        this.#failed = sources.some(({ state }) => state !== 'ok');
        this.#truncated = sources.some(({ truncated }) => truncated);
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
    this.#truncated = false;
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
      return object ? { result: object, strongDeps: [] } : undefined;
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
            set('ready', { result: object, strongDeps: [] });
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
 * Mounts a projection into a space's database for as long as the scope is open, so `db.query` returns mapped
 * rows beside replicated objects and a ref to a mapped row resolves.
 */
export const mountProjection = (
  db: EchoDatabase,
  projection: Projection,
): Effect.Effect<MountedProjection, never, Scope.Scope> =>
  Effect.gen(function* () {
    let pending: PendingPage | undefined;
    // One page at a time, so the pending page belongs to the query being run.
    const turn = yield* Semaphore.make(1);

    const provider = { create: () => new MountQuerySource(projection, () => pending) };
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        db.graph.registerQuerySourceProvider(provider);
        db.graph.registerFallbackLoadBackend(db.spaceId, makeLoadBackend(projection));
      }),
      () =>
        Effect.sync(() => {
          db.graph.unregisterQuerySourceProvider(provider);
          db.graph.unregisterFallbackLoadBackend(db.spaceId);
        }),
    );

    const readPage = Effect.fnUntraced(function* (query: Query.Query<Obj.Unknown>, request: PageRequest) {
      const page: PendingPage = { key: keyOf(query.ast), request };
      pending = page;
      const objects = yield* Effect.tryPromise({
        try: () => db.query(query).run(),
        catch: (cause) => new PageError({ message: cause instanceof Error ? cause.message : String(cause), cause }),
      });
      const { answer } = page;
      if (!answer) {
        return yield* new PageError({ message: 'The mount did not serve the query' });
      }
      const mapped = new Set(answer.objects.map(({ id }) => id));
      return { ...answer, objects: request.cursor ? objects.filter(({ id }) => mapped.has(id)) : objects };
    });

    return {
      runPage: (query, request) =>
        readPage(query, request).pipe(
          Effect.ensuring(Effect.sync(() => (pending = undefined))),
          Semaphore.withPermit(turn),
        ),
    };
  });
