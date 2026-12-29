//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';

import { Event } from '@dxos/async';
import { type Context } from '@dxos/context';
import { Obj, type Query } from '@dxos/echo';
import { type EchoDatabase, type LoadBackend, type RemoteQuerySource, type SourceEntry } from '@dxos/echo-client';
import { QueryAST } from '@dxos/echo-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EFK, type SpaceId } from '@dxos/keys';

import * as Projection from './Projection.ts';

/** A mounted projection. */
export type Mounted = {
  /**
   * Reads one page of a query with no limit through `db.query`, which itself has no cursor.
   * Replicated objects all come with the first page, before the mapped rows.
   */
  runPage(
    query: Query.Query<Obj.Unknown>,
    request: Projection.PageRequest,
  ): Effect.Effect<Projection.QueryPage, PageError>;
  /**
   * Gives a mapped object the fields its mapping marks `detail`, which a query leaves out, by reading its whole row.
   * Undefined for an object that is no row of the mount, or whose row is gone.
   */
  complete(
    object: Obj.Unknown,
  ): Effect.Effect<Obj.Unknown | undefined, Projection.QueryError | Projection.SourceFailedError>;
};

/** `db.query` failed while it read a page. */
export class PageError extends Data.TaggedError('PageError')<{ message: string; cause?: unknown }> {}

/** The page `runPage` waits for: what the source is to ask, and then its answer. */
type PendingPage = { key: string; request: Projection.PageRequest; answer?: Projection.QueryPage };

/** Identifies a query across the scope `db.query` wraps it in. */
const keyOf = (query: QueryAST.Query): string => (query.type === 'from' ? keyOf(query.query) : JSON.stringify(query));

const toEntries = (objects: Obj.Unknown[]): SourceEntry[] =>
  objects.map((object) => ({ id: object.id, result: object, resolution: { source: 'remote', time: 0 } }));

/** Whether a query reads the space: one with no scope reads every space, and one of feeds or the registry reads none. */
const readsSpace = (query: QueryAST.Query, spaceId: SpaceId): boolean => {
  const scopes: QueryAST.Scope[] = [];
  QueryAST.visit(query, (node) => {
    if (node.type === 'from' && node.from._tag === 'scope') {
      scopes.push(...node.from.scopes);
    }
  });
  return (
    scopes.length === 0 ||
    scopes.some((scope) => scope._tag === 'space' && (scope.spaceId === undefined || scope.spaceId === spaceId))
  );
};

/** What the query sources of one mount share. */
type MountState = {
  readonly projection: Projection.Projection;
  readonly spaceId: SpaceId;
  /** The sources of the live queries, which outlast the mount. */
  readonly live: Set<MountQuerySource>;
  pending?: PendingPage;
  closed: boolean;
};

/** Answers the queries of one engine from a mount's foreign tables. */
class MountQuerySource implements RemoteQuerySource {
  readonly changed = new Event<void>();
  readonly kind = 'remote';

  #open = false;
  #query?: QueryAST.Query = undefined;
  #entries: SourceEntry[] = [];
  #answers = 0;
  #failed = false;
  #failure?: string = undefined;
  #truncated = false;
  /** Discards the answer to a query the engine has since replaced. */
  #generation = 0;

  constructor(private readonly _mount: MountState) {}

  isServing(): boolean {
    return this.#open && this.#query !== undefined && this.#serves(this.#query);
  }

  answers(): number {
    return this.#answers;
  }

  isFailed(): boolean {
    return this.#failed;
  }

  failure(): string | undefined {
    return this.#failure;
  }

  isTruncated(): boolean {
    return this.#truncated;
  }

  isPending(): boolean {
    return this.isServing() && this.#answers === 0 && !this.#failed;
  }

  open(): void {
    this.#open = true;
    this._mount.live.add(this);
  }

  close(): void {
    this.#open = false;
    this._mount.live.delete(this);
    this.#reset(undefined);
  }

  /** Withdraws the mapped rows from the live query, which keeps this source after the mount closes. */
  unmount(): void {
    this.#reset(undefined);
    this.changed.emit();
  }

  getResults(): SourceEntry[] {
    return this.isServing() ? this.#entries : [];
  }

  async run(_ctx: Context, query: QueryAST.Query): Promise<SourceEntry[]> {
    if (!this.#serves(query)) {
      return [];
    }
    const pending = this._mount.pending;
    if (pending?.key !== keyOf(query)) {
      const { objects } = await EffectEx.runPromise(this._mount.projection.run(query));
      return toEntries(objects);
    }
    pending.answer = await EffectEx.runPromise(this._mount.projection.run(query, pending.request));
    return toEntries(pending.answer.objects);
  }

  update(query: QueryAST.Query): void {
    this.#reset(query);
    if (!this.isServing()) {
      return;
    }
    const generation = this.#generation;
    void EffectEx.runPromise(this._mount.projection.run(query)).then(
      ({ objects, sources, errors }) => {
        if (generation !== this.#generation) {
          return;
        }
        this.#entries = toEntries(objects);
        this.#answers++;
        const failed = sources.filter(({ state }) => state !== 'ok');
        this.#failed = failed.length > 0;
        this.#failure =
          failed.map(({ mount, state }) => errors[mount] ?? `${mount} (${state})`).join('; ') || undefined;
        this.#truncated = sources.some(({ truncated }) => truncated);
        this.changed.emit();
      },
      (error: unknown) => {
        if (generation !== this.#generation) {
          return;
        }
        this.#failed = true;
        this.#failure = error instanceof Error ? error.message : undefined;
        this.changed.emit();
      },
    );
  }

  #serves(query: QueryAST.Query): boolean {
    const { closed, spaceId, projection } = this._mount;
    return !closed && readsSpace(query, spaceId) && projection.serves(query);
  }

  #reset(query: QueryAST.Query | undefined): void {
    this.#generation++;
    this.#query = query;
    this.#entries = [];
    this.#answers = 0;
    this.#failed = false;
    this.#failure = undefined;
    this.#truncated = false;
  }
}

/** Resolves the `echo-fk` address of a mapped row, and no other URI; `db.query` still finds a row by its ECHO id. */
const makeLoadBackend = (projection: Projection.Projection): LoadBackend => {
  return {
    probe: (uri) => {
      const address = EFK.tryParse(uri);
      const object = address && projection.cachedByAddress(address);
      return object ? { result: object, strongDeps: [] } : undefined;
    },
    load: (uri, _source, set) => {
      const address = EFK.tryParse(uri);
      if (!address) {
        set('unavailable', undefined);
        return () => {};
      }
      let cancelled = false;
      void EffectEx.runPromise(projection.loadByAddress(address)).then(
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
export const mount = (
  db: EchoDatabase,
  projection: Projection.Projection,
): Effect.Effect<Mounted, never, Scope.Scope> =>
  Effect.gen(function* () {
    const state: MountState = { projection, spaceId: db.spaceId, live: new Set(), closed: false };
    // One page at a time, so the pending page belongs to the query being run.
    const turn = yield* Semaphore.make(1);

    const provider = { create: () => new MountQuerySource(state) };
    const loadBackend = makeLoadBackend(projection);
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        db.graph.registerQuerySourceProvider(provider);
        db.graph.registerFallbackLoadBackend(db.spaceId, loadBackend);
      }),
      () =>
        Effect.sync(() => {
          db.graph.unregisterQuerySourceProvider(provider);
          db.graph.unregisterFallbackLoadBackend(db.spaceId, loadBackend);
          state.closed = true;
          for (const source of [...state.live]) {
            source.unmount();
          }
        }),
    );

    const readPage = Effect.fnUntraced(function* (query: Query.Query<Obj.Unknown>, request: Projection.PageRequest) {
      const page: PendingPage = { key: keyOf(query.ast), request };
      state.pending = page;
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
      complete: (object) => {
        const address = EFK.tryParse(Obj.getURI(object).toString());
        return address ? projection.complete(address, object) : Effect.succeed(undefined);
      },
      runPage: (query, request) =>
        readPage(query, request).pipe(
          Effect.ensuring(Effect.sync(() => (state.pending = undefined))),
          Semaphore.withPermit(turn),
        ),
    };
  });
