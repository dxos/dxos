//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as EArray from 'effect/Array';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import * as Agent from '@dxos/compute/Agent';
import type * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Resource } from '@dxos/context';
import { Database, DXN, Feed, Filter, Obj, type QueryResult, Ref, Type } from '@dxos/echo';
import * as AtomEx from '@dxos/effect/AtomEx';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { BaseError } from '@dxos/errors';
import { assertArgument, invariant } from '@dxos/invariant';
import { EID, type URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { ComplexSet, isNonNullable } from '@dxos/util';

/**
 * Thread message that binds or unbinds contextual objects to a conversation.
 */
export class Binding extends Type.makeObject<Binding>(DXN.make('org.dxos.type.contextBinding', '0.1.0'))(
  Schema.Struct({
    skills: Schema.Struct({
      added: Schema.Array(Ref.Ref(Skill.Skill)),
      removed: Schema.Array(Ref.Ref(Skill.Skill)),
    }),

    objects: Schema.Struct({
      added: Schema.Array(Ref.Ref(Obj.Unknown)),
      removed: Schema.Array(Ref.Ref(Obj.Unknown)),
    }),

    /**
     * Connections whose MCP server the conversation turns on or off. A connection never named here
     * follows the space default, which is on.
     */
    connections: Schema.optional(
      Schema.Struct({
        added: Schema.Array(Ref.Ref(Obj.Unknown)),
        removed: Schema.Array(Ref.Ref(Obj.Unknown)),
      }),
    ),
  }),
) {}
/**
 * One change to the bound skills, objects and connections: a legacy `Binding` record, or a
 * `contextBind`/`contextUnbind` event.
 */
type BindingDelta = {
  readonly skills: {
    readonly added: readonly Ref.Ref<Skill.Skill>[];
    readonly removed: readonly Ref.Ref<Skill.Skill>[];
  };
  readonly objects: {
    readonly added: readonly Ref.Ref<Obj.Unknown>[];
    readonly removed: readonly Ref.Ref<Obj.Unknown>[];
  };
  readonly connections?: {
    readonly added: readonly Ref.Ref<Obj.Unknown>[];
    readonly removed: readonly Ref.Ref<Obj.Unknown>[];
  };
};

/**
 * The binding changes among a feed's items, in the order given (local order, as the query reads them).
 */
const toDeltas = (items: readonly Obj.Unknown[]): BindingDelta[] =>
  items.flatMap((item): BindingDelta[] => {
    if (Obj.instanceOf(Binding, item)) {
      return [item];
    }
    if (!Obj.instanceOf(Trajectory.Event, item)) {
      return [];
    }
    const payload = item.payload;
    switch (payload._tag) {
      case 'contextBind':
        return [
          {
            skills: { added: payload.skills, removed: [] },
            objects: { added: payload.objects, removed: [] },
            connections: { added: payload.connections ?? [], removed: [] },
          },
        ];
      case 'contextUnbind':
        return [
          {
            skills: { added: [], removed: payload.skills },
            objects: { added: [], removed: payload.objects },
            connections: { added: [], removed: payload.connections ?? [] },
          },
        ];
      default:
        return [];
    }
  });

/**
 * The events recording a binding change: one bind for what it adds, one unbind for what it removes.
 */
const toEvents = ({ skills, objects, connections }: BindingDelta): Trajectory.Event[] => {
  const sender: Trajectory.Sender = { role: 'event', name: 'context' };
  const on = connections?.added ?? [];
  const off = connections?.removed ?? [];
  return [
    ...(skills.added.length > 0 || objects.added.length > 0 || on.length > 0
      ? [
          Trajectory.make({
            payload: {
              _tag: 'contextBind',
              skills: skills.added,
              objects: objects.added,
              ...(on.length > 0 ? { connections: on } : {}),
            },
            sender,
          }),
        ]
      : []),
    ...(skills.removed.length > 0 || objects.removed.length > 0 || off.length > 0
      ? [
          Trajectory.make({
            payload: {
              _tag: 'contextUnbind',
              skills: skills.removed,
              objects: objects.removed,
              ...(off.length > 0 ? { connections: off } : {}),
            },
            sender,
          }),
        ]
      : []),
  ];
};

export type BindingProps = Partial<{
  skills: Ref.Ref<Skill.Skill>[];
  objects: Ref.Ref<Obj.Unknown>[];
}>;

export class Bindings {
  readonly skills = new ComplexSet<Ref.Ref<Skill.Skill>>((ref) => refKey(ref.uri));

  // TODO(burdon): Some DXNs have the Space prefix so only compare the object ID.
  readonly objects = new ComplexSet<Ref.Ref<Obj.Unknown>>((ref) => entityIdOf(ref.uri) ?? ref.uri);

  toJSON(): { skills: URI.URI[]; objects: URI.URI[] } {
    return {
      skills: EArray.fromIterable(this.skills).map((ref) => ref.uri),
      objects: EArray.fromIterable(this.objects).map((ref) => ref.uri),
    };
  }
}

/**
 * Bindings appended in this realm, per feed id (stable whether or not the feed is persisted yet).
 *
 * Lets {@link Binder.sync} skip its re-read when nothing here could have changed the bindings: the
 * re-read is a feed-scoped query, which waits for an index pass over every pending write, and it
 * exists only for read-your-writes — a binding written elsewhere arrives through the live query.
 */
const bindingWrites = new Map<string, number>();

/** Writes another process may have made to any feed's bindings; see {@link noteExternalBindingWrite}. */
let externalBindingWrites = 0;

const bindingWriteCount = (feed: Feed.Feed): number => (bindingWrites.get(feed.id) ?? 0) + externalBindingWrites;

/**
 * Tells this realm's binders that bindings may have been written outside it, so their next {@link Binder.sync}
 * re-reads. For a host whose tools run in another process and whose live query does not carry their writes back
 * (an EDGE agent: `enable-skills` binds in operation-service while the turn runs in compute-service).
 */
export const noteExternalBindingWrite = (): void => {
  externalBindingWrites++;
};

/** How long a sync after an external write waits for the index to return it: EDGE indexes a feed append asynchronously. */
const EXTERNAL_WRITE_WAIT_MS = 5_000;
const EXTERNAL_WRITE_POLL_MS = 250;

const countBindingWrite = (feed: Feed.Feed): void => {
  bindingWrites.set(feed.id, (bindingWrites.get(feed.id) ?? 0) + 1);
};

export type BinderOptions = {
  feed: Feed.Feed;
  runtime: Context.Context<Database.Service>;
  /** @effect/atom-react Registry for reactive state management. */
  registry?: AtomRegistry.AtomRegistry;
  /** Holds bindings in memory until {@link Binder.flush}, so the feed need not be stored yet (a draft conversation). */
  hold?: boolean;
  /**
   * Skills the conversation has unless it turned them off. Never written to its feed, so conversations that predate a
   * default get it too, and undoing a run's bindings ({@link unbindSince}) does not turn one off.
   */
  defaultSkills?: readonly Ref.Ref<Skill.Skill>[];
};

/** A change to what a conversation binds that its feed did not take; the binder shows what was bound before it. */
export class BindingNotSavedError extends BaseError.extend(
  'BindingNotSavedError',
  'The change to what this conversation can use was not saved.',
) {}

/**
 * Manages bindings of skills and objects to a conversation.
 */
export class Binder extends Resource {
  private readonly _skills = Atom.make<Skill.Skill[]>([]).pipe(Atom.keepAlive);
  private readonly _objects = Atom.make<Obj.Unknown[]>([]).pipe(Atom.keepAlive);
  private readonly _connections = Atom.make<ReadonlyMap<URI.URI, boolean>>(new Map()).pipe(Atom.keepAlive);
  /** Whether the atoms hold what the feed has saved, which they do not before a first read succeeds. */
  readonly #known = Atom.make(false).pipe(Atom.keepAlive);
  private readonly _registry: AtomRegistry.AtomRegistry;
  private readonly _feed: Feed.Feed;
  private readonly _runtime: Context.Context<Database.Service>;
  private readonly _hold: boolean;
  readonly #defaultSkills: readonly Ref.Ref<Skill.Skill>[];

  #bindingsQuery: QueryResult.QueryResult<Obj.Unknown> | undefined;

  /** Settles once the first read of the feed's bindings ends; undefined while it does not run. */
  #reading: Promise<void> | undefined;

  /** Writes that were asked for and have not ended, a failed one included until it ends. */
  readonly #writing = new Set<Promise<void>>();

  /** {@link bindingWriteCount} at the last read of the bindings query. */
  #readWrites = 0;

  /** `externalBindingWrites`, this realm's writes to the feed, and the binding items at the last read of the query. */
  #readExternal = 0;
  #readLocal = 0;
  #readItems = 0;

  /**
   * Keys of the refs the feed already binds, whether or not their targets resolve here: a registry
   * skill bound by URI never matches its resolved target's URI, so the atoms alone cannot tell it is bound.
   */
  #bound = { skills: new Set<URI.URI>(), objects: new Set<URI.URI>() };

  /** The feed's items as the bindings query last gave them. */
  #items: readonly Obj.Unknown[] = [];

  /** This binder's own changes that `#items` does not hold yet, each with the ids of the events that record it. */
  #unread: { readonly ids: readonly string[]; readonly delta: BindingDelta }[] = [];

  /** Ids of the events of failed writes: taken back from the feed, but a read made before that still returns them. */
  readonly #withdrawn = new Set<string>();

  readonly #failureListeners = new Set<(error: BindingNotSavedError) => void>();

  /** How often the binder closed, so a write that outlives a close leaves the emptied atoms alone. */
  #closes = 0;

  /** Bumped by whatever changes what is bound, so a resolution that was under way starts again. */
  #generation = 0;

  /** Stops waiting for the bound targets that the last resolution did not find. */
  #stopWaiting?: () => void;

  #pending?: BindingDelta[];

  /** Bumped by each held write, so only the latest resolution of the held bindings lands. */
  #heldGeneration = 0;

  constructor(options: BinderOptions) {
    super();
    assertArgument(options.feed, 'options.feed', 'Feed is required');
    assertArgument(options.runtime, 'options.runtime', 'Feed runtime is required');
    this._feed = options.feed;
    this._runtime = options.runtime;
    this._registry = options.registry ?? AtomEx.makeRegistry();
    this._hold = options.hold ?? false;
    this.#defaultSkills = options.defaultSkills ?? [];
  }

  /**
   * Returns the skills atom for subscription.
   */
  get skills(): Atom.Atom<Skill.Skill[]> {
    return this._skills;
  }

  /**
   * Returns the objects atom for subscription.
   */
  get objects(): Atom.Atom<Obj.Unknown[]> {
    return this._objects;
  }

  /**
   * Connections the conversation has turned on (`true`) or off (`false`), keyed by local ECHO URI.
   * One absent from the map follows the space default.
   */
  get connections(): Atom.Atom<ReadonlyMap<URI.URI, boolean>> {
    return this._connections;
  }

  getConnections(): ReadonlyMap<URI.URI, boolean> {
    return this._registry.get(this._connections);
  }

  /**
   * Whether the feed's saved bindings are read. Until they are, the other atoms can lack saved choices, so a control
   * that shows one should not present it as the conversation's. Stays false after a failed read until the binder is
   * opened again.
   */
  isKnown(): boolean {
    return this._registry.get(this.#known);
  }

  /**
   * Gets the current skills value.
   */
  getSkills(): Skill.Skill[] {
    return this._registry.get(this._skills);
  }

  /**
   * Gets the current objects value.
   */
  getObjects(): Obj.Unknown[] {
    return this._registry.get(this._objects);
  }

  /**
   * Subscribe to changes in skills.
   */
  subscribeSkills(cb: (skills: Skill.Skill[]) => void): () => void {
    return this._registry.subscribe(this._skills, () => cb(this._registry.get(this._skills)));
  }

  /**
   * Subscribe to changes in objects.
   */
  subscribeObjects(cb: (objects: Obj.Unknown[]) => void): () => void {
    return this._registry.subscribe(this._objects, () => cb(this._registry.get(this._objects)));
  }

  /**
   * Subscribe to changes of {@link isKnown}.
   */
  subscribeKnown(cb: (known: boolean) => void): () => void {
    return this._registry.subscribe(this.#known, () => cb(this.isKnown()));
  }

  /**
   * Subscribe to changes in connection states.
   */
  subscribeConnections(cb: (connections: ReadonlyMap<URI.URI, boolean>) => void): () => void {
    return this._registry.subscribe(this._connections, () => cb(this._registry.get(this._connections)));
  }

  /**
   * Subscribe to changes that could not be saved, whoever asked for them. By the time `cb` runs the binder shows what
   * was bound before the change, so the same change can be asked for again.
   */
  subscribeFailures(cb: (error: BindingNotSavedError) => void): () => void {
    this.#failureListeners.add(cb);
    return () => this.#failureListeners.delete(cb);
  }

  protected override async _open(): Promise<void> {
    if (this._hold) {
      this.#pending = [];
      this._registry.set(this.#known, true);
      return;
    }
    const following = this._follow();
    const done = () => {
      this.#reading = undefined;
    };
    // The caller of `open` gets the failure; a write needs only that the read is over.
    this.#reading = following.then(done, done);
    await following;
  }

  /**
   * Settles once the bindings the feed already holds are read, if the binder is opening, and at once otherwise. It does
   * not fail when that read does: `open` reports the failure, and the binder then has only what it is given. A write
   * waits for it, since the read would otherwise fold over what the write put in the atoms.
   */
  async whenRead(): Promise<void> {
    await this.#reading;
  }

  /**
   * Settles once every change under way at the call has ended, and at once if there is none. Fails with
   * {@link BindingNotSavedError} if one of them was not saved. A prompt waits for it, since its agent reads the feed.
   */
  async whenWritten(): Promise<void> {
    const results = await Promise.allSettled(this.#writing);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) {
      throw failed.reason;
    }
  }

  /** Runs a write after the first read of the feed's bindings, or at once when none runs, and tracks it until it ends. */
  #track(write: () => Promise<void>): Promise<void> {
    const writing = this.#reading ? this.#reading.then(write) : write();
    this.#writing.add(writing);
    const done = () => {
      this.#writing.delete(writing);
    };
    void writing.then(done, done);
    return writing;
  }

  /**
   * Writes a holding binder's bindings to its feed, which the caller has stored, as one binding. Later
   * writes go straight to the feed, which the binder does not follow.
   */
  async flush(): Promise<void> {
    const held = this.#pending;
    if (!held) {
      return;
    }
    invariant(Obj.getDatabase(this._feed), 'The feed must be stored before its bindings are flushed.');
    this.#pending = undefined;
    const closes = this.#closes;
    const { skills, objects } = reduce(held);
    const connections = connectionChanges(held);
    if (skills.size > 0 || objects.size > 0 || connections.added.length > 0 || connections.removed.length > 0) {
      try {
        await this._append({
          skills: { added: [...skills], removed: [] },
          objects: { added: [...objects], removed: [] },
          connections,
        });
      } catch (error) {
        // Still held, so the next flush writes them.
        this.#pending = held;
        await this.#restore(closes);
        throw error;
      }
    }
  }

  private async _follow(): Promise<void> {
    // Every branch walked in local order: a turn binds in its own thread, and a removal has to fold after the addition
    // it undoes, an order that never changes under the fold.
    const bindingsQuery = await RuntimeProvider.runPromise(Effect.succeed(this._runtime))(
      Feed.walk(this._feed, Filter.or(Filter.type(Binding), Filter.type(Trajectory.Event)), { branch: 'all' }),
    );
    this.#bindingsQuery = bindingsQuery;

    // Process initial state before returning.
    this.#readWrites = bindingWriteCount(this._feed);
    this.#readExternal = externalBindingWrites;
    this.#readLocal = bindingWrites.get(this._feed.id) ?? 0;
    const initialResults = await bindingsQuery.run();
    this.#readItems = initialResults.length;
    await this._updateBindings(initialResults);

    // Subscribe to future changes.
    this._ctx.onDispose(
      bindingsQuery.subscribe(async () => {
        await this._updateBindings(bindingsQuery.results);
      }),
    );
  }

  /**
   * Re-reads bindings from the feed to pick up changes made by other processes in this realm, such
   * as a tool that bound a skill. A no-op when none has been written since the last read.
   */
  async sync(): Promise<void> {
    const writes = bindingWriteCount(this._feed);
    const external = externalBindingWrites;
    if (this.#bindingsQuery && writes !== this.#readWrites) {
      // A write noted from another process is in the feed but may not be indexed yet, so a read that returns no
      // new item is retried until it does or the wait runs out.
      const awaitingExternal = external !== this.#readExternal;
      const deadline = Date.now() + (awaitingExternal ? EXTERNAL_WRITE_WAIT_MS : 0);
      let results: Obj.Unknown[];
      try {
        results = await this.#bindingsQuery.run();
      } catch (error) {
        // The query's live subscription already keeps the bindings current, so a re-read that fails
        // (an index query timing out under load) costs freshness, not correctness — and a caller
        // running this between agent turns would otherwise fail the whole agent process on it.
        log.warn('bindings sync failed; keeping the current bindings', { error });
        return;
      }
      // Every write appends one item, so the read holds a noted external write once it has grown past this realm's
      // own writes that no earlier read has returned.
      const local = bindingWrites.get(this._feed.id) ?? 0;
      const pendingLocal = local - this.#readLocal;
      const expected = this.#readItems + pendingLocal + (awaitingExternal ? 1 : 0);
      while (results.length < expected && Date.now() < deadline) {
        await EffectEx.runPromise(Effect.sleep(EXTERNAL_WRITE_POLL_MS));
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          break;
        }
        // A retry gets only the time left, so a slow index cannot hold the sync past the deadline; one that fails
        // keeps what the first read returned and leaves the writes unread, so the next sync retries them.
        const retry = await this.#bindingsQuery.run({ timeout: remaining }).catch((error) => {
          log.warn('bindings retry failed; keeping the write pending', { error });
          return undefined;
        });
        if (!retry) {
          await this._updateBindings(results);
          return;
        }
        results = retry;
      }
      log('sync', { bindingItems: results.length });
      await this._updateBindings(results);
      // Only after the update lands, so one that fails is retried by the next sync. A local write counts as read
      // only once the read has grown to hold it; one still unindexed keeps the next sync reading.
      const creditedLocal = Math.min(pendingLocal, Math.max(0, results.length - this.#readItems));
      this.#readLocal += creditedLocal;
      if (creditedLocal === pendingLocal) {
        this.#readWrites = writes;
      }
      this.#readExternal = external;
      this.#readItems = results.length;
      log('sync complete', {
        skills: this._registry.get(this._skills).length,
        // Read the meta key directly: `Skill.getKey` throws on a space-authored skill, which would
        // make a diagnostic log the thing that breaks the sync.
        skillKeys: this._registry.get(this._skills).map((skill) => Obj.getMeta(skill).key),
      });
    }
  }

  private async _updateBindings(items: readonly Obj.Unknown[]): Promise<void> {
    const read = new Set<string>(items.map(({ id }) => id));
    this.#items = items.filter(({ id }) => !this.#withdrawn.has(id));
    this.#unread = this.#unread.filter(({ ids }) => !ids.every((id) => read.has(id)));
    this.#generation++;
    // Closing replaces the context, so only the one held from before the wait tells that the binder closed.
    const ctx = this._ctx;
    await this.#resolveBindings();
    if (!ctx.disposed) {
      this._registry.set(this.#known, true);
    }
  }

  /**
   * Sets the atoms from what the feed binds and this binder's changes it does not hold yet. Loading a target can take
   * a while, so it starts again if the bindings change meanwhile: what it began with may no longer be bound.
   *
   * @param options.revert Whether to set them even if nothing is bound, for a change that has to be undone.
   */
  async #resolveBindings({ revert = false }: { revert?: boolean } = {}): Promise<void> {
    const ctx = this._ctx;
    let generation: number;
    do {
      generation = this.#generation;
      const deltas = [...toDeltas(this.#items), ...this.#unread.map(({ delta }) => delta)];
      // Skip update if no bindings - preserve existing state set by bind().
      if (
        !revert &&
        deltas.length === 0 &&
        (this.#defaultSkills.length === 0 || this._registry.get(this._skills).length > 0)
      ) {
        return;
      }

      this._registry.set(this._connections, connectionStates(deltas));
      const bindings = reduce(deltas);
      // What the feed itself binds, without the defaults, so binding a default explicitly is still recorded.
      this.#bound = {
        skills: new Set([...bindings.skills].map((ref) => refKey(ref.uri))),
        objects: new Set([...bindings.objects].map((ref) => refKey(ref.uri))),
      };

      // Folded first, so a removal the feed holds turns a default off.
      const { skills } = reduce([
        { skills: { added: this.#defaultSkills, removed: [] }, objects: { added: [], removed: [] } },
        ...deltas,
      ]);
      const skillRefs = this.#hydrate(skills);
      const objectRefs = this.#hydrate(bindings.objects);
      const [resolvedSkills, resolvedObjects] = await Promise.all([
        this._resolve(skillRefs, this._registry.get(this._skills)),
        this._resolve(objectRefs, this._registry.get(this._objects)),
      ]);
      if (ctx.disposed) {
        return;
      }
      if (generation === this.#generation) {
        this._registry.set(this._skills, this.#withoutForkedDefaults(resolvedSkills, bindings.skills));
        this._registry.set(this._objects, resolvedObjects);
        this.#awaitMissing([...skillRefs, ...objectRefs]);
        log('updated bindings', { items: deltas.length, skills: skills.size, objects: bindings.objects.size });
      }
    } while (generation !== this.#generation);
  }

  /** The refs with a resolver: one made from a URI alone has none and cannot load. */
  #hydrate<T extends Obj.Unknown>(refs: Iterable<Ref.Ref<T>>): Ref.Ref<T>[] {
    const { db } = Context.get(this._runtime, Database.Service);
    return [...refs].map((ref) => (ref.isAvailable ? ref : db.makeRef<T>(ref.uri)));
  }

  /** Resolves the bindings again once a missing target of `refs` arrives: an object replicates, or a skill is registered. */
  #awaitMissing(refs: readonly Ref.Unknown[]): void {
    this.#stopWaiting?.();
    this.#stopWaiting = undefined;
    // Reading the target is also what asks to be told of its arrival.
    const missing = refs.filter((ref) => ref.target === undefined);
    if (missing.length === 0) {
      return;
    }
    const { db } = Context.get(this._runtime, Database.Service);
    const arrived = () => {
      if (missing.some((ref) => ref.target !== undefined)) {
        this.#stopWaiting?.();
        this.#stopWaiting = undefined;
        const resolving = this.#pending ? this._resolveHeld(this.#pending) : this.#resolveBindings();
        void resolving.catch((error) => log.catch(error));
      }
    };
    const unsubscribes = [...missing.map((ref) => ref.onResolved(arrived)), db.graph.registry.changed.on(arrived)];
    this.#stopWaiting = () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }

  /** Drops a default the conversation binds its own copy of (a fork keeps the key), which would double its tools. */
  #withoutForkedDefaults(resolved: Skill.Skill[], bound: ComplexSet<Ref.Ref<Skill.Skill>>): Skill.Skill[] {
    const unbound = this.#defaultSkills.filter((ref) => !bound.has(ref)).map((ref) => ref.uri);
    const isDefault = (skill: Skill.Skill, key: string) =>
      unbound.includes(Skill.registryURI(key)) && Obj.getDatabase(skill) === undefined;
    return resolved.filter((skill) => {
      const key = Obj.getMeta(skill).key;
      return (
        key === undefined ||
        !isDefault(skill, key) ||
        !resolved.some((other) => other !== skill && Obj.getMeta(other).key === key)
      );
    });
  }

  protected override async _close(): Promise<void> {
    this.#closes++;
    this.#stopWaiting?.();
    this.#stopWaiting = undefined;
    // Reset atoms to empty state.
    this._registry.set(this.#known, false);
    this._registry.set(this._skills, []);
    this._registry.set(this._objects, []);
    this._registry.set(this._connections, new Map());
  }

  async bind(props: BindingProps): Promise<void> {
    await this.#track(() => this.#bind(props));
  }

  async #bind({ skills, objects }: BindingProps): Promise<void> {
    const currentSkills = this._registry.get(this._skills);
    const currentObjects = this._registry.get(this._objects);

    const { added: addedSkills, next: nextSkills } = this._processBindings(skills, currentSkills, this.#bound.skills);
    const { added: addedObjects, next: nextObjects } = this._processBindings(
      objects,
      currentObjects,
      this.#bound.objects,
    );
    if (!addedSkills.length && !addedObjects.length) {
      return;
    }
    addedSkills.forEach((ref) => this.#bound.skills.add(refKey(ref.uri)));
    addedObjects.forEach((ref) => this.#bound.objects.add(refKey(ref.uri)));

    // Atomic updates - subscribers notified automatically.
    this._registry.set(this._skills, nextSkills);
    this._registry.set(this._objects, nextObjects);

    log('bind', { skills: addedSkills.length, objects: addedObjects.length });
    await this._write({
      skills: { added: addedSkills, removed: [] },
      objects: { added: addedObjects, removed: [] },
    });
  }

  async unbind(props: BindingProps): Promise<void> {
    if (!props.skills?.length && !props.objects?.length) {
      return;
    }
    await this.#track(() => this.#unbind(props));
  }

  async #unbind({ skills, objects }: BindingProps): Promise<void> {
    (skills ?? []).forEach((ref) => this.#bound.skills.delete(refKey(ref.uri)));
    (objects ?? []).forEach((ref) => this.#bound.objects.delete(refKey(ref.uri)));

    // Immediately update atom state so removals are reflected before the queue round-trips.
    const removedSkillKeys = new Set((skills ?? []).map((ref) => refKey(ref.uri)));
    const removedObjectKeys = new Set((objects ?? []).map((ref) => refKey(ref.uri)));
    if (removedSkillKeys.size > 0) {
      const current = this._registry.get(this._skills);
      this._registry.set(
        this._skills,
        current.filter((obj) => !removedSkillKeys.has(refKey(Obj.getURI(obj)))),
      );
    }
    if (removedObjectKeys.size > 0) {
      const current = this._registry.get(this._objects);
      this._registry.set(
        this._objects,
        current.filter((obj) => !removedObjectKeys.has(refKey(Obj.getURI(obj)))),
      );
    }

    log('unbind', { skills: skills?.length, objects: objects?.length });
    await this._write({
      skills: { added: [], removed: skills ?? [] },
      objects: { added: [], removed: objects ?? [] },
    });
  }

  /** Turns a connection's MCP server on or off for this conversation. */
  async setConnection(connection: Ref.Ref<Obj.Unknown>, enabled: boolean): Promise<void> {
    await this.#track(() => this.#setConnection(connection, enabled));
  }

  async #setConnection(connection: Ref.Ref<Obj.Unknown>, enabled: boolean): Promise<void> {
    const key = refKey(connection.uri);
    if (this.getConnections().get(key) === enabled) {
      return;
    }
    this._registry.set(this._connections, new Map([...this.getConnections(), [key, enabled]]));
    await this._write({
      skills: { added: [], removed: [] },
      objects: { added: [], removed: [] },
      connections: enabled ? { added: [connection], removed: [] } : { added: [], removed: [connection] },
    });
  }

  private async _write(binding: BindingDelta): Promise<void> {
    if (this.#pending) {
      this.#pending.push(binding);
      await this._resolveHeld(this.#pending);
      return;
    }
    const closes = this.#closes;
    try {
      await this._append(binding);
    } catch (error) {
      await this.#restore(closes);
      const failure = new BindingNotSavedError({ cause: error });
      this.#failureListeners.forEach((listener) => listener(failure));
      throw failure;
    }
  }

  /**
   * Sets the atoms back to what is held or in the feed, after a change that was shown but not written.
   *
   * @param closes The value of `#closes` when the write began: a binder that closed since has nothing to show.
   */
  async #restore(closes: number): Promise<void> {
    if (closes !== this.#closes) {
      return;
    }
    try {
      await (this.#pending ? this._resolveHeld(this.#pending) : this.#resolveBindings({ revert: true }));
    } catch (error) {
      // The caller reports the failed write, which this must not hide.
      log.catch(error);
    }
  }

  /**
   * Sets the atoms from the held bindings. Their refs have no feed query to hydrate them, so each is
   * resolved against the database, which also spans the registry.
   */
  private async _resolveHeld(held: BindingDelta[]): Promise<void> {
    const ctx = this._ctx;
    const generation = ++this.#heldGeneration;
    const { skills, objects } = reduce(held);
    const skillRefs = this.#hydrate(skills);
    const objectRefs = this.#hydrate(objects);
    const [resolvedSkills, resolvedObjects] = await Promise.all([
      this._resolve(skillRefs, this._registry.get(this._skills)),
      this._resolve(objectRefs, this._registry.get(this._objects)),
    ]);
    if (ctx.disposed || generation !== this.#heldGeneration) {
      return;
    }
    this._registry.set(this._connections, connectionStates(held));
    this._registry.set(this._skills, resolvedSkills);
    this._registry.set(this._objects, resolvedObjects);
    this.#awaitMissing([...skillRefs, ...objectRefs]);
  }

  private async _append(binding: BindingDelta): Promise<void> {
    const events = toEvents(binding);
    const write = { ids: events.map(({ id }) => id), delta: binding };
    const run = RuntimeProvider.runPromise(Effect.succeed(this._runtime));
    this.#unread.push(write);
    this.#generation++;
    try {
      await run(Feed.append(this._feed, events));
    } catch (error) {
      this.#unread = this.#unread.filter((other) => other !== write);
      write.ids.forEach((id) => this.#withdrawn.add(id));
      this.#items = this.#items.filter(({ id }) => !this.#withdrawn.has(id));
      this.#generation++;
      // The feed keeps showing a refused write and sends it once its store is back, long after it was reported as failed.
      await run(Feed.remove(this._feed, events)).catch((removeError) => log.catch(removeError));
      throw error;
    }
    countBindingWrite(this._feed);
  }

  /**
   * Process bindings to filter duplicates (against the resolved targets and the refs already bound) and
   * determine next state.
   */
  private _processBindings<T extends Obj.Unknown>(
    refs: Ref.Ref<T>[] | undefined,
    current: T[],
    bound: ReadonlySet<URI.URI>,
  ): { added: Ref.Ref<T>[]; next: T[] } {
    const next = [...current];
    const added: Ref.Ref<T>[] = [];
    if (!refs?.length) {
      return { added, next };
    }

    const seen = new Set<URI.URI>([...bound, ...current.map((obj) => refKey(Obj.getURI(obj)))]);
    for (const ref of refs) {
      const key = refKey(ref.uri);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      added.push(ref);

      // Only resolve target if available (has target or resolver).
      if (ref.isAvailable) {
        const target = ref.target;
        if (target) {
          next.push(target);
        }
      }
    }

    return { added, next };
  }

  /**
   * Resolve references to objects, loading them first if needed and falling back to existing objects.
   * DXN refs (e.g. `dxn:org.dxos.skill.database`) resolve via the wired-up ECHO ref resolver
   * which already spans both the space DB and the hypergraph registry.
   */
  private async _resolve<T extends Obj.Unknown>(refs: Iterable<Ref.Ref<T>>, current: T[]): Promise<T[]> {
    const refArray = [...refs];

    // Load all refs that need loading.
    await Promise.all(refArray.map((ref) => ref.tryLoad()));

    const resolved = refArray
      .map((ref) => {
        let target: T | undefined;
        // Only resolve target if available (has target or resolver).
        if (ref.isAvailable) {
          target = ref.target;
        }

        // Fallback to existing object.
        const found = target ?? current.find((obj) => refKey(Obj.getURI(obj)) === refKey(ref.uri));
        if (!found) {
          // A binding that cannot load (e.g. a registry skill the host never registered) would otherwise
          // vanish from the session without trace.
          log.warn('unresolved context binding', { uri: ref.uri });
        }
        return found;
      })
      .filter(isNonNullable);
    // Two refs can lead to one object, once it was merged into another.
    return [...new Map(resolved.map((obj) => [Obj.getURI(obj), obj])).values()];
  }
}

/**
 * Reduces bindings into the sets of skills and objects they leave bound.
 *
 * Order-sensitive: a later removal must fold after the addition it undoes, so callers pass items
 * in local order.
 */
const reduce = (items: readonly BindingDelta[]): Bindings =>
  Function.pipe(
    items,
    EArray.reduce(new Bindings(), (context, { skills, objects }) => {
      skills.added.forEach((ref) => context.skills.add(ref));
      skills.removed.forEach((ref) => context.skills.delete(ref));

      objects.added.forEach((ref) => context.objects.add(ref));
      objects.removed.forEach((ref) => {
        const removedId = entityIdOf(ref.uri);
        for (const obj of context.objects) {
          if (obj.uri === ref.uri || (removedId !== undefined && entityIdOf(obj.uri) === removedId)) {
            context.objects.delete(obj);
          }
        }
      });

      return context;
    }),
  );

/**
 * Each connection a conversation has turned on or off, keyed by local ECHO URI; the latest binding
 * that names it wins. Callers pass deltas in local order, as the feed query reads them.
 */
export const connectionStates = (items: readonly BindingDelta[]): ReadonlyMap<URI.URI, boolean> => {
  const states = new Map<URI.URI, boolean>();
  for (const { connections } of items) {
    connections?.added.forEach((ref) => states.set(refKey(ref.uri), true));
    connections?.removed.forEach((ref) => states.set(refKey(ref.uri), false));
  }
  return states;
};

/**
 * Whether a connection's MCP server is on in a conversation with these states. A space's connection
 * is on unless turned off; a built-in server (keyed in the registry) is off unless turned on.
 */
export const isConnectionOn = (states: ReadonlyMap<URI.URI, boolean>, connection: Obj.Unknown): boolean =>
  states.get(connectionKey(connection)) ?? Obj.getMeta(connection).key === undefined;

/**
 * The ref a binding records a connection by. A built-in server is a registry object made afresh in
 * each process, so it is named by its key, which every process shares.
 */
export const connectionRef = (connection: Obj.Unknown): Ref.Ref<Obj.Unknown> =>
  Obj.getMeta(connection).key !== undefined
    ? Ref.fromURI(Obj.getURI(connection, { prefer: 'named' }))
    : Ref.make(connection);

const connectionKey = (connection: Obj.Unknown): URI.URI => refKey(connectionRef(connection).uri);

/** The net connection changes of held bindings, as one binding writes them. */
const connectionChanges = (
  items: readonly BindingDelta[],
): { added: Ref.Ref<Obj.Unknown>[]; removed: Ref.Ref<Obj.Unknown>[] } => {
  const latest = new Map<URI.URI, { ref: Ref.Ref<Obj.Unknown>; enabled: boolean }>();
  for (const { connections } of items) {
    connections?.added.forEach((ref) => latest.set(refKey(ref.uri), { ref, enabled: true }));
    connections?.removed.forEach((ref) => latest.set(refKey(ref.uri), { ref, enabled: false }));
  }
  const changes = [...latest.values()];
  return {
    added: changes.filter(({ enabled }) => enabled).map(({ ref }) => ref),
    removed: changes.filter(({ enabled }) => !enabled).map(({ ref }) => ref),
  };
};

/**
 * The connections a conversation's feed has turned on or off, read once (see {@link connectionStates}).
 */
export const boundConnections = (
  feed: Feed.Feed,
): Effect.Effect<ReadonlyMap<URI.URI, boolean>, never, Database.Service> =>
  Feed.walk(feed, Filter.or(Filter.type(Binding), Filter.type(Trajectory.Event)), { branch: 'all' }).run.pipe(
    Effect.map((items) => connectionStates(toDeltas(items))),
  );

/**
 * The objects a conversation's feed currently binds, read once: for a reader that needs the bound
 * set at one moment without holding a {@link Binder} open.
 */
export const boundObjects = (feed: Feed.Feed): Effect.Effect<Ref.Ref<Obj.Unknown>[], never, Database.Service> =>
  Effect.map(readBindings(feed), ({ objects }) => [...objects]);

/** The skills and objects a conversation's feed currently binds, read once. */
export const readBindings = (feed: Feed.Feed): Effect.Effect<Bindings, never, Database.Service> =>
  Feed.walk(feed, Filter.or(Filter.type(Binding), Filter.type(Trajectory.Event)), { branch: 'all' }).run.pipe(
    Effect.map((items) => reduce(toDeltas(items))),
  );

/** Unbinds the skills and objects bound to a conversation since `before` was read. */
export const unbindSince = Effect.fnUntraced(function* (feed: Feed.Feed, before: Bindings) {
  const { skills, objects } = yield* readBindings(feed);
  const runtime = yield* Effect.context<Database.Service>();
  const binder = new Binder({ feed, runtime });
  yield* Effect.promise(() =>
    binder.use((binder: Binder) =>
      binder.unbind({
        skills: [...skills].filter((ref) => !before.skills.has(ref)),
        objects: [...objects].filter((ref) => !before.objects.has(ref)),
      }),
    ),
  );
});

/** The entity id an ECHO URI names; none for any other URI. */
const entityIdOf = (uri: URI.URI): string | undefined => {
  const echoUri = EID.tryParse(uri);
  return echoUri ? EID.getEntityId(echoUri) : undefined;
};

/**
 * Identity of a bound ref: an ECHO URI compares in its local form, since some carry the space and some do not.
 */
const refKey = (uri: URI.URI): URI.URI => {
  const echoUri = EID.tryParse(uri);
  return echoUri ? EID.toLocal(echoUri) : uri;
};

/** Services the current-session helpers below read the session through. */
type CurrentSessionServices = Process.ManagerService | Database.Service;

/**
 * Runs `use` with a {@link Binder} open on the feed of the session the calling process works for.
 */
export const useCurrentBinder = <A, E, R>(
  use: (binder: Binder) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E | Agent.NoCurrentSessionError, R | CurrentSessionServices> =>
  Effect.gen(function* () {
    const feed = yield* Agent.currentFeed;
    const runtime = yield* Effect.context<Database.Service>();
    const binder = yield* EffectEx.acquireReleaseResource(() => new Binder({ feed, runtime }));
    return yield* use(binder);
  }).pipe(Effect.scoped);

/** Objects bound to the current session that match `filter`. */
export const queryCurrent = <T extends Obj.Unknown>(
  filter: Filter.Filter<T>,
): Effect.Effect<T[], Agent.NoCurrentSessionError, CurrentSessionServices> =>
  useCurrentBinder((binder) =>
    Effect.sync(() => {
      const match = Filter.toPredicate(filter);
      return binder.getObjects().filter(match);
    }),
  );

/** Binds skills and/or objects to the current session. */
export const bindCurrent = (
  props: BindingProps,
): Effect.Effect<void, Agent.NoCurrentSessionError, CurrentSessionServices> =>
  useCurrentBinder((binder) => Effect.promise(() => binder.bind(props)));
