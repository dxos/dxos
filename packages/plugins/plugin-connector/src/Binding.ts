//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schedule from 'effect/Schedule';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Progress from '@dxos/app-toolkit/Progress';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Routine from '@dxos/compute/Routine';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trigger from '@dxos/compute/Trigger';
import type * as TriggerEvent from '@dxos/compute/TriggerEvent';
import { Database, type Error as EchoError, EID, Filter, Key, Obj, Query, Ref, Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { type AccessToken, Connection, Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import * as RoutinePath from '@dxos/plugin-routine/RoutinePath';
import * as Wire from '@dxos/plugin-routine/Wire';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import { ConnectorSpec } from '#types';

import { SYNC_TEMPLATE_ID, connectionDeckSubject } from './constants.ts';
import {
  ConnectionAuthExpiredError,
  ConnectionSyncError,
  SyncRoutineMissingError,
  TargetAccountMismatchError,
  isUnauthorizedError,
} from './errors.ts';
import { ConnectorNamespace } from './namespace.ts';

/**
 * The binding between a local object (a Mailbox, a Calendar) and the remote feed a `Connection` syncs
 * into it: a `Cursor` targeting the object, authenticated by the connection's access token.
 *
 * A binding outlives its credential. Deleting a connection leaves the cursor in place — its synced
 * range, merge snapshots and delta token describe the remote *account*, not the credential — so the
 * binding goes dormant rather than away, and `find` reports the object as unbound until a connection
 * backs it again. Which is why almost everything here is keyed on the cursor or the target it binds.
 */

//
// Predicates.
//

/**
 * Entity id a ref addresses, or `undefined` if its URI is not an `echo:` EID.
 *
 * Refs must never be compared by raw `uri` string: one `echo:` EID has several spellings for the
 * same object — the canonical local `echo:///<id>`, the legacy local `echo:/<id>` still present in
 * persisted data, and the qualified `echo://<spaceId>/<id>` — so a cursor stored under one spelling
 * would not match a freshly-made ref under another, and a binding would read as absent. `EID.parse`
 * (which `getEntityId` applies) normalizes all three.
 */
const refEntityId = (ref: Ref.Ref<any>): string | undefined => {
  const uri = EID.tryParse(ref.uri);
  return uri === undefined ? undefined : EID.getEntityId(uri);
};

/**
 * Navigation subject for a connection, for a caller that has to send the user to it — e.g. to
 * reauthenticate after its provider rejected the stored credential.
 */
export const connectionSubject = (spaceId: string, connectionId: string): string =>
  connectionDeckSubject(GraphPath.getSpacePath(spaceId), connectionId);

/**
 * True when `cursor` is an external-sync cursor authenticated by `connection`'s access token.
 * `Cursor` no longer relates to `Connection` directly (that coupling was removed to make `Cursor`
 * an infrastructure type) — a connection's cursors are found by matching `spec.source` against its
 * `accessToken`. Fuzzy if an access token is ever shared across connections.
 */
export const isForConnection = (
  cursor: Cursor.Cursor,
  connection: Connection.Connection,
): cursor is Cursor.ExternalCursor => {
  if (!Cursor.isExternal(cursor)) {
    return false;
  }
  const source = refEntityId(cursor.spec.source);
  return source !== undefined && connection.accessToken !== undefined && source === refEntityId(connection.accessToken);
};

/** True when `cursor`'s `spec.target` is the given object. */
export const targets = (cursor: Cursor.Cursor, target: Obj.Unknown): boolean =>
  refEntityId(cursor.spec.target) === target.id;

/** True when `accessToken` is the credential `connection` authenticates with. */
export const isTokenFor = (accessToken: AccessToken.AccessToken, connection: Connection.Connection): boolean =>
  connection.accessToken !== undefined && refEntityId(connection.accessToken) === accessToken.id;

//
// Lookup.
//

/** An object's binding: the external cursor that syncs it, plus the connection authenticating it. */
export type Binding = {
  cursor: Cursor.ExternalCursor;
  connection: Connection.Connection;
};

/**
 * The external-sync {@link Cursor} targeting `target` together with the {@link Connection} whose
 * access token authenticates it, or `undefined` when the target has no such pair.
 *
 * Both halves are required because deleting a connection does not cascade to the cursors referencing
 * its access token, and a target holding such an orphan cannot sync — read as bound it would offer
 * neither Connect (suppressed by the binding) nor Sync (suppressed by the missing connection). Pure
 * over already-read lists so graph extensions and React hooks share one notion of "bound".
 */
export const find = (
  cursors: readonly Cursor.Cursor[],
  connections: readonly Connection.Connection[],
  target: Obj.Unknown,
): Binding | undefined => {
  for (const cursor of cursors) {
    if (!Cursor.isExternal(cursor) || !targets(cursor, target)) {
      continue;
    }
    const connection = connections.find((candidate) => isForConnection(cursor, candidate));
    if (connection) {
      return { cursor, connection };
    }
  }
};

/**
 * {@link find} over the target's whole space.
 *
 * `Cursor` has no reverse-ref index on `spec.target` (it's one level below a discriminated-union
 * struct field, which the typed `Query.referencedBy` key doesn't reach), so this scans every cursor
 * in the space and filters — mirrors this plugin's other cursor lookups.
 */
export const query = (target: Obj.Unknown): Effect.Effect<Binding | undefined, never, Database.Service> =>
  Effect.gen(function* () {
    const cursors = yield* Database.query(Filter.type(Cursor.Cursor)).run;
    const connections = yield* Database.query(Filter.type(Connection.Connection)).run;
    return find(cursors, connections, target);
  });

/**
 * The external-sync {@link Cursor} whose target is the given object (mailbox, calendar, …), when a
 * connection still backs it. The cursor's `spec.source` is the access token that authenticates sync
 * for that object; credentials and sync re-invocation flow from it.
 */
export const queryCursor = (
  target: Obj.Unknown,
): Effect.Effect<Cursor.ExternalCursor | undefined, never, Database.Service> =>
  query(target).pipe(Effect.map((binding) => binding?.cursor));

/**
 * External cursors targeting `target` that no {@link Connection} backs — dormant bindings, holding the
 * progress of a sync whose credential was deleted. They are kept rather than discarded (see
 * `prepare`): the synced range and merge snapshots they carry are what let a re-bind of the
 * same account resume instead of re-walking the whole horizon.
 */
export const findDormant = (
  cursors: readonly Cursor.Cursor[],
  connections: readonly Connection.Connection[],
  target: Obj.Unknown,
): Cursor.ExternalCursor[] =>
  cursors.filter(
    (cursor): cursor is Cursor.ExternalCursor =>
      Cursor.isExternal(cursor) &&
      targets(cursor, target) &&
      !connections.some((connection) => isForConnection(cursor, connection)),
  );

/** {@link findDormant} over the target's whole space. */
export const queryDormant = (target: Obj.Unknown): Effect.Effect<Cursor.ExternalCursor[], never, Database.Service> =>
  Effect.gen(function* () {
    const cursors = yield* Database.query(Filter.type(Cursor.Cursor)).run;
    const connections = yield* Database.query(Filter.type(Connection.Connection)).run;
    return findDormant(cursors, connections, target);
  });

//
// The account a target syncs, recorded on the target itself.
//

/**
 * Verdict of {@link checkAccount}.
 * - `match`: the target is already synced from this account, so its dormant binding may be resumed.
 * - `unknown`: nothing recorded on either side — bind, record, but start the sync from scratch.
 * - `mismatch`: the target holds another account's data; binding it here would merge two accounts.
 */
export type AccountCheck = 'match' | 'unknown' | 'mismatch';

/**
 * The remote account a bindable target (Mailbox, Calendar, …) mirrors, recorded on the target itself as
 * a foreign key `{ source: <service host>, id: <account> }`.
 *
 * The account describes the target, not the binding: it says whose data the object already holds, so it
 * has to outlive both the credential (deleted with its `Connection`) and the cursor. It is what makes
 * "may this binding resume?" answerable, and what stops a mailbox full of one account's mail from being
 * re-bound to another.
 */
export const readAccount = (target: Obj.Unknown, source: string): string | undefined =>
  Obj.getKeys(target, source)[0]?.id;

/** Records the account a target is synced from; a no-op when one is already recorded for `source`. */
export const recordAccount = (target: Obj.Unknown, source: string, account: string): void => {
  if (readAccount(target, source) !== undefined) {
    return;
  }
  Obj.update(target, (target) => {
    Obj.getMeta(target).keys.push({ source, id: account });
  });
};

/**
 * Whether `account` may bind `target`. Refuses only on contradiction: an unrecorded account (every
 * target that predates this record) or a credential that reports no account is not evidence of a match,
 * so it binds without inheriting the dormant binding's progress.
 */
export const checkAccount = (target: Obj.Unknown, source: string, account: string | undefined): AccountCheck => {
  const recorded = readAccount(target, source);
  if (recorded === undefined || account === undefined) {
    return 'unknown';
  }
  return recorded === account ? 'match' : 'mismatch';
};

//
// Schedule: the sync Routine and trigger driving a binding.
//

/**
 * Finds the sync trigger of `connection`'s sync Routine: the trigger carries the connection as its
 * `input.connection`, so the reverse-ref from the connection reaches it whether or not a Routine owns
 * it. One Routine covers the whole account — its operation fans out over every binding at run time
 * (see {@link syncAll}) — so a binding added later needs no schedule of its own.
 */
export const findTrigger = (connection: Connection.Connection) =>
  Effect.gen(function* () {
    const triggers = yield* Database.query(Query.select(Filter.id(connection.id)).referencedBy(Trigger.Trigger)).run;
    return triggers.find((trigger) => !!trigger.spec);
  });

/**
 * Finds `connection`'s sync Routine — the owner of its sync trigger. Deleting a connection must take
 * this Routine with it, or the schedule keeps firing against a connection that is gone.
 */
export const findRoutine = (
  connection: Connection.Connection,
): Effect.Effect<Routine.Routine | undefined, never, Database.Service> =>
  Effect.gen(function* () {
    const trigger = yield* findTrigger(connection);
    const owner = trigger ? Obj.getParent(trigger) : undefined;
    return owner && Obj.instanceOf(Routine.Routine, owner) ? owner : undefined;
  });

/**
 * The sync trigger a Routine owns, read straight off its `triggers` array.
 *
 * Unlike {@link findTrigger} this needs no query, so it sees a Routine the caller just persisted — the
 * reverse-ref index lags a write, and a lookup racing it reports the Routine as missing.
 */
export const triggerOfRoutine = (routine: Routine.Routine): Trigger.Trigger | undefined =>
  routine.triggers
    .map((ref) => ref.target)
    .find((trigger): trigger is Trigger.Trigger => Obj.instanceOf(Trigger.Trigger, trigger) && !!trigger.spec);

/**
 * The space's {@link Trigger.ManagerService}. The monitor has space affinity, so it is
 * resolved through the app's {@link Capabilities.ServiceBroker} rather than taken from the ambient
 * runtime; resolution fails where no such capability exists (CLI, workerd), which is why this layer
 * carries an error channel.
 */
export const triggerMonitorLayer = (
  spaceId: Key.SpaceId,
): Layer.Layer<
  Trigger.ManagerService,
  Capability.NotFoundError | ServiceBroker.ServiceNotAvailableError,
  Capability.Service
> =>
  Layer.unwrap(
    Capability.get(Capabilities.ServiceBroker).pipe(
      Effect.map((resolver) =>
        ServiceBroker.provide({ space: spaceId }, Trigger.ManagerService).pipe(
          Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, resolver)),
        ),
      ),
    ),
  );

/**
 * Force-runs a sync trigger through the monitor, which routes a `remote` trigger to EDGE and a local
 * one to the trigger dispatcher — the dispatcher being what carries the run's durable execution, so
 * a batched sync continues past its first capped run. The synthetic tick stands in for the timer
 * event a scheduled fire would have supplied. `data` reaches a remote run too, through EDGE's force-run.
 */
export const fireTrigger = (
  trigger: Trigger.Trigger,
  data?: TriggerEvent.DirectEvent['data'],
): Effect.Effect<void, Trigger.TriggerDisabledError, Trigger.ManagerService> =>
  Effect.gen(function* () {
    const monitor = yield* Trigger.ManagerService;
    // `data` (the pressed binding, for pressed-first ordering) rides on a `DirectEvent` so the
    // trigger's `{{event.data.*}}` input templates pick it up; the dispatcher keeps the event across
    // `runAgain` retries, so the hint survives continuation rounds.
    const event = data
      ? ({ data } satisfies TriggerEvent.DirectEvent)
      : ({ tick: Date.now() } satisfies TriggerEvent.TimerEvent);
    yield* monitor.invokeTrigger({ trigger, event });
  });

/**
 * Builds a connection's sync Routine as a fully-wired but *unpersisted* draft: one Routine per
 * account, wrapping a trigger built from the connector's declared `sync.trigger` spec — running on
 * EDGE when the connector declares `remote`, otherwise locally — bound to the connector's own sync
 * operation, whose input is the connection rather than any one binding. The operation fans out over
 * every binding at run time (see {@link syncAll}), so targets added or removed later are covered
 * without touching the Routine.
 *
 * `priority` is an event template: a manual sync from one target's button carries that binding on the
 * fire event for pressed-first ordering, while a scheduled fire resolves it to nothing.
 *
 * Nothing is written here. The draft is shown editable in the create-routine form and persisted on
 * Save, so a sync Routine is never created behind the user's back — which is also why there is no
 * in-flight dedupe: two racing callers open one dialog between them rather than persisting twice.
 */
export const scaffoldRoutine = ({
  name,
  connection,
  operation,
  spec,
  remote,
}: {
  name?: string;
  connection: Connection.Connection;
  operation: Operation.Definition<ConnectorSpec.SyncInput, ConnectorSpec.SyncOutput>;
  spec: Trigger.Spec;
  remote?: boolean;
}): Routine.Routine => {
  // `remote` is left unset for a local connector rather than written as `false`, so the trigger editor
  // shows the schema default instead of a stored choice the connector never made.
  const trigger = Trigger.make({
    enabled: true,
    ...(remote ? { remote: true } : {}),
    spec,
    input: { connection: Ref.make(connection), priority: '{{event.data.priority}}' },
  });

  return Wire.makeRoutine({
    // Label the Routine after the account so several connections stay distinguishable.
    name: name ?? routineName(connection),
    // A connector's sync is statically defined and already in the registry, so the Routine refers to
    // it by key rather than persisting a copy into the space.
    spec: { kind: 'runnable', runnable: Ref.fromURI(operation.meta.key) },
    trigger,
  });
};

const routineName = (connection: Connection.Connection): string => {
  const label = Obj.getLabel(connection) ?? connection.name;
  return label ? `Sync — ${label}` : 'Sync';
};

//
// Running a sync.
//

/** How many of a connection's bindings sync at once. */
const SYNC_CONCURRENCY = 2;

/**
 * The shared fan-out every connector's sync operation wraps: resolves the connection's external-sync
 * cursors and runs `sync` for each, bounded so a manual account sync does not hit the provider with a
 * burst of requests. `priority` (a cursor id, carried by a target's sync button through the trigger
 * event) sorts that binding to the front, so the pressed target grabs a slot immediately while its
 * siblings queue.
 *
 * Isolation: every binding's outcome — output, typed failure, or defect — is collected, so one broken
 * binding neither interrupts a concurrent sibling mid-run (which could tear a feed-append from its
 * cursor advance) nor starves the queued rest. After every binding has had its turn, the worst outcome
 * is surfaced once: an auth expiry first (it is actionable), then the first failure, then the first
 * defect. HTTP 401s — arriving as typed provider failures or as defects — are retagged
 * {@link ConnectionAuthExpiredError} so the failure toast offers reauthentication.
 *
 * Continuation: a binding's `Operation.runAgain()` (a capped run with work left) is likewise collected
 * and re-raised once at the operation level — a dispatcher-driven run re-invokes the operation with
 * the same event, and the durable per-binding cursors resume where they left off. A failure outranks
 * the re-raise; the capped binding's cursor resumes on the next scheduled run regardless.
 *
 * `outputs` collects each binding's result in fan-out order, so an operation with a meaningful output
 * (new-message counts, say) can fold them.
 */
export const syncAll = <A, E, R>({
  connection: connectionRef,
  priority,
  sync: syncBinding,
}: {
  connection: Ref.Ref<Connection.Connection>;
  priority?: string | undefined;
  sync: (binding: Cursor.ExternalCursor) => Effect.Effect<A, E, R>;
}): Effect.Effect<{ synced: number; outputs: A[] }, E | ConnectionAuthExpiredError, Exclude<R, Database.Service>> =>
  Effect.gen(function* () {
    // Loads through the ref's own resolver, so a trigger-delivered input whose target is not yet in the
    // working set still loads; only a ref with no resolver at all cannot. A connection created just
    // before the sync fired may not have replicated yet, so the load waits for it.
    const connection = connectionRef.isAvailable
      ? yield* loadReplicated(connectionRef).pipe(
          Effect.orElseSucceed((): Connection.Connection | undefined => undefined),
        )
      : undefined;
    const db = connection ? Obj.getDatabase(connection) : undefined;
    if (!connection || !db) {
      log.warn('sync skipped: connection is not resolvable', { uri: connectionRef.uri });
      return { synced: 0, outputs: [] };
    }
    const cursors = yield* Database.query(Filter.type(Cursor.Cursor)).run.pipe(
      Effect.provide(Database.layer(db)),
      Effect.map((results) =>
        results.filter((cursor): cursor is Cursor.ExternalCursor => isForConnection(cursor, connection)),
      ),
      Effect.orElseSucceed((): Cursor.ExternalCursor[] => []),
    );
    const expected = priority ? yield* loadExpectedBinding(db, connection, priority) : undefined;
    const known = expected && !cursors.some((cursor) => cursor.id === expected.id) ? [...cursors, expected] : cursors;
    const live = yield* Effect.filter(known, hasTarget);

    const ordered = priority ? [...live].sort((a, b) => rank(a, priority) - rank(b, priority)) : live;

    // Serialized invocation the reauth toast runs on click — data (operation key + input), not a live
    // callback, since it rides on the error across the process boundary.
    const openConnection = Operation.prepare(LayoutOperation.Open, {
      subject: [connectionSubject(db.spaceId, connection.id)],
      navigation: 'immediate',
    });

    const retag401 = (cause: unknown): ConnectionAuthExpiredError =>
      new ConnectionAuthExpiredError({ connectionId: connection.id, action: openConnection, cause });

    // Every binding resolves to a tagged outcome so the fan-out never fails or dies mid-flight — one
    // broken binding must not interrupt a sibling between its feed append and cursor advance. Tagged
    // (rather than sentinel `undefined`) so a `void`-returning sync's outputs survive collection.
    type Outcome =
      | { kind: 'output'; output: A }
      | { kind: 'rerun' }
      | { kind: 'failure'; failure: E | ConnectionAuthExpiredError }
      | { kind: 'defect'; defect: unknown };
    const outcomes: Outcome[] = yield* Effect.all(
      ordered.map((binding) =>
        syncBinding(binding).pipe(
          // The connection's database, resolved once above: Composer's invoker is wired without a
          // `databaseResolver`, so a per-binding sync would otherwise have no Database service.
          Effect.provide(Database.layer(db)),
          Effect.map((output): Outcome => ({ kind: 'output', output })),
          // Provider 401s reach here typed (a handler that `Effect.result`s its API calls re-fails
          // them) or as defects (a handler whose nested operation invocation `orDie`d them) — retag
          // on both channels.
          Effect.catch((error) =>
            Effect.succeed<Outcome>({ kind: 'failure', failure: isUnauthorizedError(error) ? retag401(error) : error }),
          ),
          Effect.catchDefect((defect) =>
            Effect.succeed<Outcome>(
              Process.RunAgainError.is(defect)
                ? { kind: 'rerun' }
                : isUnauthorizedError(defect)
                  ? { kind: 'failure', failure: retag401(defect) }
                  : { kind: 'defect', defect },
            ),
          ),
        ),
      ),
      { concurrency: SYNC_CONCURRENCY },
    );

    // Auth expiry outranks other failures (it carries the reauthenticate affordance); any failure
    // outranks a continuation re-raise. Per-binding state (`Cursor.recordError`/`advance`) was already
    // stamped by the handler, so surfacing one error loses nothing durable.
    const failures = outcomes.filter((outcome): outcome is Outcome & { kind: 'failure' } => outcome.kind === 'failure');
    const failure = failures.find((outcome) => outcome.failure instanceof ConnectionAuthExpiredError) ?? failures.at(0);
    if (failure) {
      return yield* Effect.fail(failure.failure);
    }
    const defect = outcomes.find((outcome): outcome is Outcome & { kind: 'defect' } => outcome.kind === 'defect');
    if (defect) {
      return yield* Effect.die(defect.defect);
    }
    if (outcomes.some((outcome) => outcome.kind === 'rerun')) {
      // `runAgain` raises a defect; `orDie` collapses its phantom `void` error type.
      return yield* Operation.runAgain().pipe(Effect.orDie);
    }

    return {
      synced: live.length,
      outputs: outcomes.flatMap((outcome) => (outcome.kind === 'output' ? [outcome.output] : [])),
    };
  });

/** In-run retries before {@link loadReplicated} hands a missing object to a continuation (about 7.5 s). */
const REPLICATION_RETRIES = Schedule.exponential(Duration.millis(500), 2).pipe(Schedule.upTo({ times: 4 }));

/** How long after an object's creation a miss is still put down to replication lag. */
const REPLICATION_MAX_AGE = Duration.minutes(5);

export interface LoadReplicatedOptions extends Ref.LoadOptions {
  /** Retries within this run before `Operation.runAgain()`. */
  readonly retries?: Schedule.Schedule<unknown, unknown>;
  /** Age (from the object's id) past which a miss is final. */
  readonly maxAge?: Duration.Input;
}

/**
 * Loads an object a sync may start before it has replicated, such as a binding the client created just
 * before firing the sync. Retries briefly within the run, then calls `Operation.runAgain()` so a
 * continuation tries again. Fails with `EntityNotFoundError` once the object is older than `maxAge`.
 */
export const loadReplicated = <T>(
  ref: Ref.Ref<T>,
  { retries = REPLICATION_RETRIES, maxAge = REPLICATION_MAX_AGE, ...options }: LoadReplicatedOptions = {},
): Effect.Effect<T, EchoError.EntityNotFoundError> =>
  Effect.suspend(() => {
    const eid = EID.tryParse(ref.uri);
    const entityId = eid && EID.getEntityId(eid);
    const age = entityId ? Date.now() - Key.EntityId.getTimestamp(entityId) : Infinity;
    // An object already past `maxAge` is not coming, so its miss is final without waiting.
    if (age >= Duration.toMillis(maxAge)) {
      return Database.load(ref, options);
    }
    return Database.load(ref, options).pipe(
      Effect.retry({ schedule: retries }),
      Effect.catchTag('EntityNotFoundError', () => {
        log.info('object not replicated yet; running again', { uri: ref.uri, age });
        // `runAgain` raises a defect; `orDie` collapses its phantom `void` error type.
        return Operation.runAgain().pipe(Effect.orDie);
      }),
    );
  });

/**
 * The binding a sync was fired for (`priority`), once it and its target have replicated: a target
 * bound and synced straight away can reach the runtime after the run starts, and the cursor query
 * can miss a binding the index has not caught up with.
 */
const loadExpectedBinding = (
  db: Database.Database,
  connection: Connection.Connection,
  cursorId: string,
): Effect.Effect<Cursor.ExternalCursor | undefined> =>
  Effect.gen(function* () {
    if (!Key.EntityId.isValid(cursorId)) {
      return undefined;
    }
    const cursor = yield* loadReplicated(db.makeRef(EID.make({ entityId: cursorId })));
    if (!Obj.instanceOf(Cursor.Cursor, cursor) || !isForConnection(cursor, connection)) {
      return undefined;
    }
    yield* loadReplicated(cursor.spec.target, { deleted: 'include' });
    return cursor;
  }).pipe(Effect.catchTag('EntityNotFoundError', () => Effect.succeed(undefined)));

/**
 * Whether a binding's target still exists. Deleting a target (a Mailbox, a Calendar) leaves its cursor
 * behind, and one binding that cannot load its target would fail the whole account sync. Tombstones load
 * too, so a deleted target is answered by the index, not by the fallback that downloads every feed in the
 * space looking for it.
 */
const hasTarget = (cursor: Cursor.ExternalCursor): Effect.Effect<boolean> =>
  Database.load(cursor.spec.target, { deleted: 'include' }).pipe(
    Effect.map((target) => !Obj.isDeleted(target)),
    Effect.catchTag('EntityNotFoundError', () => Effect.succeed(false)),
    Effect.tap((exists) =>
      exists ? Effect.void : Effect.sync(() => log.warn('sync skipped: binding target is gone', { cursor: cursor.id })),
    ),
  );

/** Priority cursor first; otherwise keep query order. */
const rank = (cursor: Cursor.ExternalCursor, priority: string): number => (cursor.id === priority ? 0 : 1);

/**
 * Runs a connection's sync, by whichever path its connector declares.
 *
 * A connector with a `sync.trigger` spec is kept in sync by the connection's Routine, so the sync is
 * run by force-running that Routine's trigger — the dispatcher is what drives the run, including
 * `Operation.runAgain()` continuation, so a capped run finishes its remaining batches. `priority` (a
 * binding's cursor id) rides on the fire event for pressed-first ordering. Routines are only created
 * through the create-routine form, never silently: when the connection has none (deleted, or declined
 * at creation) this fails with {@link SyncRoutineMissingError} so a UI caller can offer the seeded form
 * (see {@link syncOrOfferRoutine}). A connector with no trigger spec syncs on demand only: its sync
 * operation is invoked directly, accepting that a capped run's remaining batches wait (nothing drives
 * continuation outside the dispatcher).
 */
export const runSync = ({
  connection,
  connector,
  spaceId,
  priority,
}: {
  connection: Connection.Connection;
  connector: ConnectorSpec.ConnectorEntry;
  spaceId: Key.SpaceId;
  priority?: string;
}): Effect.Effect<
  void,
  ConnectionSyncError | SyncRoutineMissingError | Trigger.TriggerDisabledError,
  Database.Service | Operation.Service | Capability.Service
> =>
  Effect.gen(function* () {
    const syncSpec = connector.sync;
    if (!syncSpec) {
      return;
    }

    if (!syncSpec.trigger) {
      return yield* Operation.invoke(
        syncSpec.operation,
        { connection: Ref.make(connection), priority },
        { spaceId },
      ).pipe(
        Effect.asVoid,
        // Continuation is dispatcher-driven; a direct invocation surfaces `runAgain` as a defect.
        // Accept the partial sync — an on-demand connector's next manual sync resumes the cursor.
        Effect.catchDefect((defect) =>
          Process.RunAgainError.is(defect)
            ? Effect.sync(() => log.info('sync capped; more on next run', { connectorId: connector.id }))
            : Effect.die(defect),
        ),
        // A missing sync handler means the sync never started; the connector is the only context a caller can act on.
        Effect.mapError((cause) => new ConnectionSyncError({ connectorId: connector.id, cause })),
      );
    }

    const trigger = yield* findTrigger(connection);
    if (!trigger) {
      return yield* Effect.fail(new SyncRoutineMissingError({ connectorId: connector.id }));
    }

    yield* fireSyncTrigger({ trigger, connectorId: connector.id, spaceId, priority });
  });

/**
 * {@link fireTrigger} through the space's monitor. A monitor that cannot be resolved means the sync never started
 * ({@link ConnectionSyncError}); a switched-off trigger fails as itself so UI callers can point at its routine.
 * Every target the run will sync shows as syncing from the moment it is fired; see {@link withPendingSyncMonitors}.
 */
const fireSyncTrigger = ({
  trigger,
  connectorId,
  spaceId,
  priority,
}: {
  trigger: Trigger.Trigger;
  connectorId: string;
  spaceId: Key.SpaceId;
  priority?: string;
}): Effect.Effect<void, ConnectionSyncError | Trigger.TriggerDisabledError, Capability.Service> =>
  Effect.gen(function* () {
    const [registry] = yield* Capability.getAll(AppCapabilities.ProgressRegistry);
    // A trigger switched off here fails before it fires, so it gets no meter.
    const targets = registry && trigger.enabled ? syncTargets(trigger) : [];
    yield* withPendingSyncMonitors(
      registry,
      targets,
      fireTrigger(trigger, priority ? { priority } : undefined).pipe(
        Effect.provide(
          triggerMonitorLayer(spaceId).pipe(
            Layer.catch((cause) =>
              Layer.effect(Trigger.ManagerService, Effect.fail(new ConnectionSyncError({ connectorId, cause }))),
            ),
          ),
        ),
      ),
    );
  });

/**
 * The live targets of the connection the trigger's input names: every binding the run will sync. Read from what is
 * already loaded, with no I/O, so drawing the meters never holds up or drops the sync it precedes: a load or query
 * could wait on replication or a search of every feed in the space, and fail. A target not loaded yet shows when
 * its run reports.
 */
const syncTargets = (trigger: Trigger.Trigger): Obj.Unknown[] => {
  const db = Obj.getDatabase(trigger);
  const connection = trigger.input?.connection;
  if (!db || !Ref.isRef(connection)) {
    return [];
  }

  try {
    const loaded = connection.peek();
    if (!Obj.instanceOf(Connection.Connection, loaded)) {
      return [];
    }
    // The cursor query stays live while the graph shows a bound target; a target is read through its ref, since an
    // unsubscribed query keeps its first answer.
    return db
      .query(Filter.type(Cursor.Cursor))
      .runSync()
      .flatMap((cursor) => {
        const target = isForConnection(cursor, loaded) ? cursor.spec.target.peek() : undefined;
        return target && !Obj.isDeleted(target) ? [target] : [];
      });
  } catch (error) {
    log.info('sync targets not resolved; no early progress', { error });
    return [];
  }
};

/**
 * How long a pending sync meter waits after the request ends for the run's first progress update: just past
 * EDGE's 60 s invocation deadline, by which time a live run has reported or been killed.
 */
export const PENDING_SYNC_TIMEOUT_MS = 70_000;

/**
 * Error a pending sync meter shows when no run took it over in time.
 * TODO(mykola): A successful sync can end here too, since EDGE progress is best effort; see the TODO in
 *  plugin-client's `trace-progress.ts`.
 */
export const PENDING_SYNC_TIMEOUT_ERROR = 'Timed out: sync reported no progress';

/**
 * Runs `request` (the sync request) with each target's sync meter showing from the moment it is made.
 *
 * A run registers its meter itself under {@link Progress.createSyncKey}, but only when its first progress update
 * reaches this client, which for a run on EDGE is a round trip later. That registration replaces the pending
 * entry under the same key, and a replaced handle's `fail`/`remove` change nothing the registry shows, so the two
 * never fight. A target whose meter is already running is left alone: re-registering would reset the count of the
 * run reporting into it. A failed request fails the meters with its error; a switched-off trigger clears them. A
 * meter no run takes over fails {@link PENDING_SYNC_TIMEOUT_MS} after the request ends and stays until dismissed,
 * so a sync that never started reads as an error rather than vanishing.
 */
export const withPendingSyncMonitors = <A, E, R>(
  registry: AppCapabilities.ProgressRegistry | undefined,
  targets: readonly Obj.Unknown[],
  request: Effect.Effect<A, E, R>,
  { timeoutMs = PENDING_SYNC_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Effect.Effect<A, E, R> =>
  Effect.gen(function* () {
    const running = new Set(
      registry
        ?.snapshot()
        .tasks.filter((task) => task.status === 'running')
        .map((task) => task.name),
    );
    const monitors = targets.flatMap((target) => {
      const key = Progress.createSyncKey(target);
      if (!registry || running.has(key)) {
        return [];
      }
      const label = Obj.getLabel(target);
      return [registry.register(key, { label: label ? `Syncing ${label}` : 'Syncing' })];
    });
    if (monitors.length === 0) {
      return yield* request;
    }

    // A failure or defect shows on the meters (EDGE refusals arrive as defects). An abandoned request, or a
    // switched-off trigger that ran nothing and that the caller reports itself, clears them.
    const result = yield* request.pipe(
      Effect.onError((cause) =>
        Effect.sync(() => {
          const error = Cause.squash(cause);
          if (Cause.hasInterruptsOnly(cause) || error instanceof Trigger.TriggerDisabledError) {
            monitors.forEach((monitor) => monitor.remove());
            return;
          }
          const message = error instanceof Error ? error.message : String(error);
          monitors.forEach((monitor) => monitor.fail(message));
        }),
      ),
    );

    // Timed from the end of the request, not the press: a request still in flight (a routine form left open) is
    // not a run that failed to report, and failing it would re-enable Sync mid-request.
    yield* Effect.sleep(timeoutMs).pipe(
      Effect.andThen(Effect.sync(() => monitors.forEach((monitor) => monitor.fail(PENDING_SYNC_TIMEOUT_ERROR)))),
      Effect.forkDetach,
    );

    return result;
  });

/**
 * {@link runSync} with the sync button's recreation path: when the account's sync Routine is missing
 * (deleted, or declined at creation), the seeded create-routine form opens instead — over `subject` (a
 * bound target, or the connection itself) — and saving it runs the sync the press asked for.
 * Cancelling runs nothing. A routine that exists but is switched off gets a toast pointing at the
 * routines panel instead. Shared by every sync affordance: a target's sync button, the connection
 * article, and the connection's nav-tree action.
 */
export const syncOrOfferRoutine = ({
  connection,
  connector,
  db,
  priority,
  subject,
}: {
  connection: Connection.Connection;
  connector: ConnectorSpec.ConnectorEntry;
  db: Database.Database;
  priority?: string;
  subject?: Obj.Unknown;
}): Effect.Effect<void, ConnectionSyncError, Capability.Service | Operation.Service> =>
  runSync({ connection, connector, spaceId: db.spaceId, priority }).pipe(
    Effect.catchTag('SyncRoutineMissingError', () =>
      Effect.gen(function* () {
        const invoker = yield* Operation.Service;
        const capabilities = yield* Capability.Service;
        const result = yield* invoker.invoke(SpaceOperation.OpenObjectForm, {
          target: db,
          typename: Type.getTypename(Routine.Routine),
          defaults: { templateId: SYNC_TEMPLATE_ID, subject: subject ?? connection },
          navigable: false,
        });
        const created = result?.target;
        if (created) {
          // Forked, not yielded: the offer is done once the routine exists, and the caller waited
          // for the dialog already — it should not also wait out the first sync.
          Effect.runFork(
            syncCreatedRoutine({ created, connector, spaceId: db.spaceId, priority }).pipe(
              Effect.catchTag('TriggerDisabledError', () => reportSyncRoutineDisabled(db.spaceId)),
              Effect.provideService(Operation.Service, invoker),
              Effect.provideService(Capability.Service, capabilities),
              Effect.catch((error) => Effect.sync(() => log.warn('sync after routine created failed', { error }))),
              // A force-run EDGE fails other than as switched off arrives as a defect, which the typed
              // catch above would let escape unreported.
              Effect.catchDefect((defect) =>
                Effect.sync(() => log.warn('sync after routine created died', { defect })),
              ),
            ),
          );
        }
      }).pipe(Effect.catch((error) => Effect.sync(() => log.warn('offer sync routine failed', { error })))),
    ),
    Effect.catchTag('TriggerDisabledError', () => reportSyncRoutineDisabled(db.spaceId)),
    Effect.provide(Database.layer(db)),
  );

/**
 * Tells the user a sync did nothing because the routine that drives it is switched off, with a button to
 * the routines panel where it can be switched back on.
 */
const reportSyncRoutineDisabled = (spaceId: Key.SpaceId): Effect.Effect<void, never, Operation.Service> =>
  Effect.gen(function* () {
    const invoker = yield* Operation.Service;
    yield* Operation.invoke(LayoutOperation.AddToast, {
      id: `${ConnectorNamespace.key}.sync-routine-disabled`,
      icon: 'ph--warning--regular',
      title: ['sync-routine-disabled.title', { ns: ConnectorNamespace.key }],
      description: ['sync-routine-disabled.description', { ns: ConnectorNamespace.key }],
      actionLabel: ['open-routines.label', { ns: ConnectorNamespace.key }],
      actionAlt: ['open-routines.label', { ns: ConnectorNamespace.key }],
      onAction: () =>
        void invoker.invokePromise(LayoutOperation.Open, {
          subject: [RoutinePath.getRoutinesSettingsPath(spaceId)],
          workspace: GraphPath.getSpacePath(spaceId),
        }),
    });
  }).pipe(Effect.catch((error) => Effect.sync(() => log.warn('sync routine disabled toast failed', { error }))));

/**
 * Runs the sync the user asked for by saving the offered create-routine form — the Sync button's
 * recreation path and the connect flow's dialog both land here.
 *
 * The trigger comes off the created Routine rather than from a lookup: the reverse-ref index lags the
 * write, so {@link findTrigger} called this early reports the Routine as missing — which is what
 * silently dropped this sync. Nothing re-opens the dialog from here either; a save that somehow
 * produced no trigger logs and stops, rather than looping the user back into the form. A routine saved
 * switched off fails with {@link Trigger.TriggerDisabledError}.
 */
export const syncCreatedRoutine = ({
  created,
  connector,
  spaceId,
  priority,
}: {
  created: Obj.Unknown;
  connector: ConnectorSpec.ConnectorEntry;
  spaceId: Key.SpaceId;
  priority?: string;
}): Effect.Effect<void, ConnectionSyncError | Trigger.TriggerDisabledError, Capability.Service> =>
  Effect.gen(function* () {
    const trigger = Obj.instanceOf(Routine.Routine, created) ? triggerOfRoutine(created) : undefined;
    if (!trigger) {
      log.warn('saved routine carries no sync trigger; nothing to run', { connectorId: connector.id });
      return;
    }

    yield* fireSyncTrigger({ trigger, connectorId: connector.id, spaceId, priority });
  });

/**
 * Syncs a single sync target (a Mailbox, Calendar, …) by way of its binding's connection: the
 * account's sync Routine runs with the pressed binding as `priority`, so this target syncs first while
 * its siblings queue behind it. No-op for an object that is not bound to a live connection.
 *
 * When the account's sync Routine is missing, the seeded create-routine form opens instead and saving
 * runs the sync — see {@link syncOrOfferRoutine}.
 */
export const sync = (
  target: Obj.Unknown,
): Effect.Effect<void, ConnectionSyncError, Capability.Service | Operation.Service> =>
  Effect.gen(function* () {
    const db = Obj.getDatabase(target);
    if (!db) {
      return;
    }

    yield* Effect.gen(function* () {
      const binding = yield* query(target);
      if (!binding) {
        return;
      }

      const { cursor, connection } = binding;
      const connectors = (yield* Capability.getAll(ConnectorSpec.Connector)).flat();
      const connector = connectors.find((entry) => entry.id === connection.connectorId);
      if (!connector) {
        return;
      }

      yield* syncOrOfferRoutine({ connection, connector, db, priority: cursor.id, subject: target });
    }).pipe(
      Effect.provide(Database.layer(db)),
      // Resolving the binding and its connector can fail the same way the sync itself can, so the
      // caller sees one error type either way.
      Effect.mapError((error) =>
        error instanceof ConnectionSyncError ? error : new ConnectionSyncError({ cause: error }),
      ),
    );
  });

//
// Lifecycle: suspend, resume, refuse, remove.
//

/**
 * Removes a dormant binding, plus any per-binding sync Routine still pointed at it. The Routine owns its
 * trigger, so removing it takes the trigger too. An account-level Routine is not reached from here — it
 * references the connection, never the cursor, so it is removed with the connection (see
 * {@link findRoutine}).
 */
export const remove = (cursor: Cursor.ExternalCursor): Effect.Effect<void, never, Database.Service> =>
  Effect.gen(function* () {
    const routines = yield* Database.query(
      Query.select(Filter.id(cursor.id)).referencedBy(Trigger.Trigger).referencedBy(Routine.Routine, 'triggers'),
    ).run;
    for (const routine of routines) {
      yield* Database.remove(routine);
    }
    yield* Database.remove(cursor);
  });

export type PrepareOptions = {
  /** Object being bound (Mailbox, Calendar, …). */
  target: Obj.Unknown;
  /** Credential the connection authenticates with; its `source` keys the target's account record. */
  accessToken: AccessToken.AccessToken;
  /** Reference to the same credential, written onto a resumed cursor. */
  source: Ref.Ref<AccessToken.AccessToken>;
  /** Remote target id, when the connector binds several (calendars, boards); must also match to resume. */
  externalId?: string;
};

/**
 * Settles what a target's existing state means for a new binding, and records the account it is now
 * synced from. Returns the cursor the caller should use, or `undefined` when it should create a fresh
 * one. Fails with {@link TargetAccountMismatchError} — before mutating anything — when the target
 * already syncs a different account.
 *
 * Resuming is gated on the account rather than on the target alone because the cursor is a resume
 * position, not just an association: `max` is a provider timestamp, so inheriting another account's
 * watermark would leave every message older than it unfetched, silently.
 */
export const prepare = ({
  target,
  accessToken,
  source,
  externalId,
}: PrepareOptions): Effect.Effect<Cursor.ExternalCursor | undefined, TargetAccountMismatchError, Database.Service> =>
  Effect.gen(function* () {
    const account = accessToken.account;
    // Read the record before comparing so the refusal narrows both values by control flow; a
    // `checkAccount` verdict alone would leave them optional at the call site.
    const recorded = readAccount(target, accessToken.source);
    if (recorded !== undefined && account !== undefined && recorded !== account) {
      return yield* Effect.fail(
        new TargetAccountMismatchError({ targetId: target.id, expected: recorded, actual: account }),
      );
    }
    const confirmed = recorded !== undefined && account !== undefined;

    const orphaned = yield* queryDormant(target);
    // Scoped to the remote target being bound: a dormant cursor carrying no `externalId` is a
    // single-target binding, not a wildcard, so a multi-target connector must not inherit its `max` for
    // an arbitrary calendar or board — that watermark is a provider timestamp, and everything older than
    // it would stay unfetched.
    const forThisTarget = (cursor: Cursor.ExternalCursor) =>
      externalId === undefined ? cursor.spec.externalId === undefined : cursor.spec.externalId === externalId;
    // Only a confirmed account may inherit progress; an unrecorded one starts over.
    const adopted = confirmed ? orphaned.find(forThisTarget) : undefined;
    // Confined to the confirmed path: an unrecorded account (every target bound before accounts were
    // recorded) declines to inherit progress, but discarding it would force a full re-walk.
    if (confirmed) {
      for (const cursor of orphaned) {
        // Only a duplicate for the *same* remote target is cleaned up; another target's progress, and a
        // single-target cursor this multi-target bind declined to adopt, are left where they are.
        if (cursor !== adopted && forThisTarget(cursor)) {
          yield* remove(cursor);
        }
      }
    }

    if (account !== undefined) {
      recordAccount(target, accessToken.source, account);
    }
    if (!adopted) {
      return undefined;
    }

    Cursor.rebindSource(adopted, source);
    // No schedule is restored here: the sync Routine belongs to the connection, and a re-connect binds
    // a *new* one, so the account has no Routine until the user saves the create-routine form the next
    // sync affordance offers them.
    log.info('resumed dormant binding', { account, target: target.id, max: adopted.max });
    return adopted;
  });

/**
 * Tells the user why a completed sign-in bound nothing. The credential is real and the connection is
 * kept — only the binding is refused — so without this the flow looks like it simply did nothing. The
 * accounts themselves are not named: a `Label` carries no interpolation params, and the log has them.
 */
export const reportAccountMismatch: Effect.Effect<void, never, Operation.Service> = Effect.ignore(
  Operation.invoke(LayoutOperation.AddToast, {
    id: `${ConnectorNamespace.key}.account-mismatch`,
    icon: 'ph--warning--regular',
    title: ['account-mismatch.title', { ns: ConnectorNamespace.key }],
    description: ['account-mismatch.description', { ns: ConnectorNamespace.key }],
  }),
);

/**
 * Bind `target` to an existing `connection` as a sync target: an external cursor authenticated by
 * the connection's access token, plus the recurring sync trigger the connector declares. Binding is
 * always a deliberate act — the connector-auth menu's reuse entry, or the coordinator completing a
 * sign-in — so nothing calls this on a user's behalf.
 */
export const bind = ({
  connection,
  connector,
  target,
}: {
  connection: Connection.Connection;
  connector: ConnectorSpec.ConnectorEntry | undefined;
  target: Ref.Ref<Obj.Unknown>;
}): Effect.Effect<Cursor.ExternalCursor, TargetAccountMismatchError, Database.Service> =>
  Effect.gen(function* () {
    const object = yield* Database.load(target).pipe(Effect.orDie);
    const accessToken = yield* Database.load(Connection.getAccessToken(connection)).pipe(Effect.orDie);
    // Settled first: a target that syncs another account is refused before anything is written.
    const adopted = yield* prepare({
      target: object,
      accessToken,
      source: Connection.getAccessToken(connection),
    });
    const name = accessToken.account;
    if (name) {
      Obj.update(object, (object) => Obj.setLabel(object, name));
    }
    if (adopted) {
      return adopted;
    }
    const cursor = yield* Database.add(Cursor.makeExternal({ source: Connection.getAccessToken(connection), target }));
    invariant(Cursor.isExternal(cursor));
    return cursor;
  });
