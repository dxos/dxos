//
// Copyright 2021 DXOS.org
//

import { type JsonObject, create } from '@bufbuild/protobuf';
import * as EffectContext from 'effect/Context';
import * as EffectStream from 'effect/Stream';
import isEqualWith from 'lodash.isequalwith';

import {
  Event,
  MulticastObservable,
  Mutex,
  Trigger,
  asyncTimeout,
  scheduleMicroTask,
  scheduleTask,
  scheduleTaskInterval,
  synchronized,
} from '@dxos/async';
import {
  type ClientServicesProvider,
  type ExportSpaceOptions,
  type Space,
  SPACE_TAG,
  type SpaceInternal,
  SpaceProperties,
} from '@dxos/client-protocol';
import { Context, cancelWithContext } from '@dxos/context';
import { type SpecificCredential, credentialsOfType } from '@dxos/credentials/assertions';
import {
  type CustomInspectable,
  type CustomInspectFunction,
  inspectCustom,
  loadashEqualityFn,
  todo,
  warnAfterTimeout,
} from '@dxos/debug';
import { Filter, Obj } from '@dxos/echo';
import {
  type DatabaseImpl,
  type EchoClient,
  type EchoDatabase,
  type ExportWorkingSetOptions,
  type SpaceSyncState,
} from '@dxos/echo-client';
import { isEdgePeerId } from '@dxos/echo-protocol';
import { invariant } from '@dxos/invariant';
import { type PublicKey, type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import {
  type ListenHandle,
  RpcClosedError,
  type WorkingSetRow,
  decodeError,
  runServiceCall,
  runServiceEffect,
  subscribeStream,
} from '@dxos/protocols';
import { fromPublicKey, packJson, requirePublicKey, toTimeframe } from '@dxos/protocols/buf';
import { Invitation, Invitation_Kind, SpaceState } from '@dxos/protocols/buf/dxos/client/invitation_pb';
import {
  type Contact,
  type Space_PipelineState,
  Space_PipelineStateSchema,
  type Space as SpaceData,
  type SpaceMember,
} from '@dxos/protocols/buf/dxos/client/services_pb';
import { EdgeReplicationSetting } from '@dxos/protocols/buf/dxos/echo/metadata_pb';
import { type SpaceSnapshot } from '@dxos/protocols/buf/dxos/echo/snapshot_pb';
import {
  type Credential,
  type Epoch,
  MembershipPolicy,
  SpaceMember_Role,
} from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { type GossipMessage } from '@dxos/protocols/buf/dxos/mesh/teleport/gossip_pb';
import { SpacesService } from '@dxos/protocols/rpc';
import { Timeframe } from '@dxos/timeframe';
import { trace } from '@dxos/tracing';

import { RPC_TIMEOUT } from '../common.ts';
import { InvitationsProxy } from '../invitations/index.ts';
import { createDeviceLocalBranchStore } from './branch-store.ts';

const EPOCH_CREATION_TIMEOUT = 60_000;
const SPACE_ROOT_MIGRATION_TIMEOUT = 60_000;

const INITIALIZATION_RETRY_BASE_MS = 1_000;
const INITIALIZATION_RETRY_MAX_MS = 30_000;

/** Hands a space the working set a boot cache persisted for it, once. */
export type TakeWorkingSet = (spaceId: string) => WorkingSetRow[] | undefined;

/**
 * Returns the {@link Space} that owns the given object, or `undefined`.
 *
 * Use {@link Obj.getDatabase} when you only need DB/`spaceId` access; this
 * helper is retained only for callers that need {@link Space} proxy members
 * (`properties`, `members`, `key`, `state`, `listen`, identity).
 *
 * @deprecated Use {@link Obj.getDatabase} instead.
 */
// TODO(burdon): Hypergraph.getSpace()?
export const getSpace = (object?: any): Space | undefined => {
  if (!object) {
    return undefined;
  }

  const db = Obj.getDatabase(object);
  const id = db?.spaceId;
  if (id && '_getOwningObject' in db.graph) {
    const owner = (db.graph as { _getOwningObject: (id: SpaceId) => unknown })._getOwningObject(id);
    if (owner instanceof SpaceProxy) {
      return owner;
    }
  }

  return undefined;
};

export class SpaceProxy implements Space, CustomInspectable {
  readonly [SPACE_TAG] = true as const;

  private _ctx = Context.default();

  /**
   * Sent whenever any space data changes.
   */
  private readonly _anySpaceUpdate = new Event<SpaceData>();

  /** The root last handed to the database, so an unchanged root is not re-applied on every update. */
  private _appliedSpaceRoot: string | undefined;

  /** The newest root the host reported, so an older update still queued on the lock cannot bring its root back. */
  private _latestSpaceRoot: string | undefined;

  /** Serializes root changes, which also run outside the instance lock while initialization holds it. */
  private readonly _spaceRootMutex = new Mutex();

  /** Set while initialization, holding the instance lock, waits for the space properties. */
  private _awaitingProperties = false;

  /** A destroyed proxy is never reused; updates still queued on the lock must not open its database again. */
  private _destroyed = false;

  /**
   * @internal
   * To update the space query when a space changes.
   */
  // TODO(dmaretskyi): Make private.
  public readonly _stateUpdate = new Event<SpaceState>();

  private readonly _pipelineUpdate = new Event<Space_PipelineState>();

  // TODO(dmaretskyi): Reconcile initialization states.

  /**
   * @internal
   * To unlock internal operations that should happen after the database is initialized but before initialize() completes.
   */
  public readonly _databaseInitialized = new Trigger();

  /**
   * @internal
   * Space proxy is fully initialized, database open, state is READY.
   */
  public readonly _initializationComplete = new Trigger();

  private _initializing = false;

  /** Set by a failed initialization, whose rejected triggers the next attempt re-arms. */
  private _initializationFailed = false;

  private _initializationRetries = 0;

  /**
   * @internal
   */
  _initialized = false;

  private readonly _db!: DatabaseImpl;
  private readonly _internal!: SpaceInternal;
  private readonly _invitationsProxy: InvitationsProxy;

  private readonly _state = MulticastObservable.from(this._stateUpdate, SpaceState.SPACE_CLOSED);
  private readonly _pipeline = MulticastObservable.from(this._pipelineUpdate, create(Space_PipelineStateSchema, {}));
  private readonly _membersUpdate = new Event<SpaceMember[]>();
  private readonly _members = MulticastObservable.from(this._membersUpdate, []);

  private _databaseOpen = false;
  private _error: Error | undefined = undefined;
  private _properties?: Obj.OfShape<SpaceProperties> = undefined;

  /**
   * When true, the space is waiting for the backend to finish re-initializing after a reconnect.
   * During this period, state updates that would regress from READY are ignored.
   * Once the backend reaches READY again, normal processing resumes.
   */
  private _awaitingBackendReady = false;

  constructor(
    private _clientServices: ClientServicesProvider,
    private _data: SpaceData,
    private readonly _echoClient: EchoClient,
    private readonly _runtime: EffectContext.Context<never> = EffectContext.empty(),
    private readonly _takeWorkingSet?: TakeWorkingSet,
  ) {
    log('construct', { key: _data.spaceKey, state: SpaceState[_data.state] });
    invariant(this._clientServices.services.InvitationsService, 'InvitationsService not available');
    this._invitationsProxy = new InvitationsProxy(
      this._clientServices.services.InvitationsService,
      this._clientServices.services.IdentityService,
      () => ({
        kind: Invitation_Kind.SPACE,
        spaceKey: fromPublicKey(this.key),
      }),
    );

    this._db = _echoClient.constructDatabase({
      spaceId: this.id,
      spaceKey: this.key,
      owningObject: this,
      branchStore: createDeviceLocalBranchStore(this.id),
      createEpoch: (automergeRootUrl) =>
        this._createEpoch({ migration: SpacesService.Migration.enums.REPLACE_AUTOMERGE_ROOT, automergeRootUrl }),
    });

    const self = this;
    this._internal = {
      get db() {
        return self._db;
      },
      get data() {
        return self._data;
      },
      createEpoch: this._createEpoch.bind(this),
      getCredentials: this._getCredentials.bind(this),
      getEpochs: this._getEpochs.bind(this),
      removeMember: this._removeMember.bind(this),
      migrate: this._migrate.bind(this),
      setEdgeReplicationPreference: this._setEdgeReplicationPreference.bind(this),
      migrateSpaceRoot: this._migrateSpaceRoot.bind(this),
      syncToEdge: this._syncToEdge.bind(this),
      export: this._export.bind(this),
    };

    this._error = this._data.error ? decodeError(this._data.error) : undefined;

    // Update observables.
    this._stateUpdate.emit(this._currentState);
    this._pipelineUpdate.emit(_data.pipeline ?? create(Space_PipelineStateSchema, {}));
    this._membersUpdate.emit(_data.members ?? []);
  }

  toJSON() {
    return {
      id: this.id,
      db: this._db.toJSON(),
      state: SpaceState[this.state.get()],
    };
  }

  get id(): SpaceId {
    return this._data.id as SpaceId;
  }

  get key() {
    return requirePublicKey(this._data.spaceKey);
  }

  get tags(): string[] {
    return this._data.tags ?? [];
  }

  get membershipPolicy(): MembershipPolicy {
    return this._data.membershipPolicy ?? MembershipPolicy.INVITE;
  }

  get db(): EchoDatabase {
    return this._db;
  }

  get isOpen() {
    return this._data.state === SpaceState.SPACE_READY && this._initialized;
  }

  get properties(): Obj.OfShape<SpaceProperties> {
    this._throwIfNotInitialized();
    invariant(this._properties, 'Properties not available');
    return this._properties;
  }

  get state() {
    return this._state;
  }

  /**
   * @inheritdoc
   */
  get pipeline() {
    return this._pipeline;
  }

  /**
   * @inheritdoc
   */
  get invitations() {
    return this._invitationsProxy.created;
  }

  /**
   * @inheritdoc
   */
  get members() {
    return this._members;
  }

  /**
   * @inheritdoc
   */
  get internal(): SpaceInternal {
    return this._internal;
  }

  get error(): Error | undefined {
    return this._error;
  }

  get [Symbol.toStringTag](): string {
    return 'SpaceProxy';
  }

  [inspectCustom]: CustomInspectFunction = (depth, options, inspect) => {
    return `${options.stylize(this[Symbol.toStringTag], 'special')} ${inspect({
      id: this.id,
      state: SpaceState[this.state.get()],
    })}`;
  };

  /**
   * Current state of the space.
   * The database is ready to be used in `SpaceState.SPACE_READY` state.
   * Presence is available in `SpaceState.SPACE_CONTROL_ONLY` state.
   */
  private get _currentState(): SpaceState {
    if (this._data.state === SpaceState.SPACE_READY && !this._initialized) {
      return SpaceState.SPACE_INITIALIZING;
    } else {
      return this._data.state;
    }
  }

  /**
   * Called by SpaceList before open() to ensure this._ctx carries the parent trace context
   * before initialization has run.
   * @internal Package-private.
   */
  _setParentCtx(parentCtx: Context): void {
    if (!this._initialized && !this._initializing) {
      this._ctx = new Context({ parent: parentCtx });
    }
  }

  /**
   * Called by SpaceList to notify that a reconnection is starting.
   * The space will ignore state updates until the backend reaches READY again.
   * @internal Package-private.
   */
  _notifyReconnecting(): void {
    if (this._initialized && this._data.state === SpaceState.SPACE_READY) {
      this._awaitingBackendReady = true;
      log('entering reconnecting state', { key: this.key });
    }
  }

  /**
   * Called by EchoProxy to update this space instance.
   * Called once on initial creation.
   * @internal Package-private.
   */
  async _processSpaceUpdate(ctx: Context, space: SpaceData): Promise<void> {
    this._latestSpaceRoot = space.pipeline?.directoryUrl ?? this._latestSpaceRoot;
    if (this._awaitingProperties) {
      // The properties may be reachable only from this root, and the lock is not released until they are found.
      await this._applyLatestSpaceRoot();
    }
    await this._applySpaceUpdate(ctx, space);
  }

  @synchronized
  private async _applySpaceUpdate(ctx: Context, space: SpaceData): Promise<void> {
    if (this._destroyed) {
      return;
    }

    // During reconnection, if we're waiting for the backend to re-initialize,
    // ignore all updates until it reaches READY (or REQUIRES_MIGRATION) again.
    if (this._awaitingBackendReady) {
      if (space.state === SpaceState.SPACE_READY || space.state === SpaceState.SPACE_REQUIRES_MIGRATION) {
        // Backend is ready again, resume normal processing.
        this._awaitingBackendReady = false;
        log('backend ready, resuming updates', { key: this.key, state: SpaceState[space.state] });
      } else {
        // Still waiting for backend to be ready, ignore this update.
        log('ignoring update while awaiting backend ready', { key: this.key, ignoredState: SpaceState[space.state] });
        return;
      }
    }

    const emitEvent = shouldUpdate(this._data, space);
    const emitPipelineEvent = shouldPipelineUpdate(this._data, space);
    const emitMembersEvent = shouldMembersUpdate(this._data.members, space.members);
    const isFirstTimeInitializing =
      space.state === SpaceState.SPACE_READY &&
      !(this._initialized || this._initializing) &&
      // A failed initialization starts over when the space returns to ready, not on every re-sent ready update.
      (!this._initializationFailed || this._data.state !== SpaceState.SPACE_READY);
    const isReopening =
      this._data.state !== SpaceState.SPACE_READY && space.state === SpaceState.SPACE_READY && !this._databaseOpen;
    const shouldReset = this._databaseOpen && space.state === SpaceState.SPACE_REQUIRES_MIGRATION;

    log('update', {
      key: space.spaceKey,
      prevState: SpaceState[this._data.state],
      state: SpaceState[space.state],
      emitEvent,
      emitPipelineEvent,
      emitMembersEvent,
      isFirstTimeInitializing,
      isReopening,
      edgeReplication: space.edgeReplication,
    });

    this._data = space;

    if (isFirstTimeInitializing) {
      await this._initialize(ctx);
    } else if (isReopening) {
      this._ctx = new Context({ parent: ctx });
      await this._initializeDb(ctx);
    } else if (shouldReset) {
      await this._reset();
    }

    if (space.error) {
      this._error = decodeError(space.error);
    }

    if (this._initialized) {
      // Transition onto new automerge root. The host re-sends the space several times a second while
      // its feeds advance, and the root is the same in nearly all of them, so the unchanged case is
      // dropped here rather than walked down into the database only to be discarded.
      await this._applyLatestSpaceRoot();
    }

    this._anySpaceUpdate.emit(space);
    if (emitEvent) {
      this._stateUpdate.emit(this._currentState);
    }
    if (emitPipelineEvent) {
      this._pipelineUpdate.emit(space.pipeline ?? create(Space_PipelineStateSchema, {}));
    }
    if (emitMembersEvent) {
      this._membersUpdate.emit(space.members!);
    }
  }

  private async _applyLatestSpaceRoot(): Promise<void> {
    await this._spaceRootMutex.executeSynchronized(async () => {
      const automergeRoot = this._latestSpaceRoot;
      if (this._destroyed || !automergeRoot || automergeRoot === this._appliedSpaceRoot) {
        return;
      }
      log('set space root', { spaceKey: this.key, automergeRoot });
      this._appliedSpaceRoot = automergeRoot;
      await this._db.setSpaceRoot(automergeRoot);
    });
  }

  private async _initialize(ctx: Context): Promise<void> {
    if (this._initializing || this._initialized) {
      return;
    }

    this._ctx = new Context({ parent: ctx });
    if (this._initializationFailed) {
      this._initializationFailed = false;
      this._databaseInitialized.reset();
      this._initializationComplete.reset();
    }

    log('initializing...', { space: this.key });
    this._initializing = true;
    try {
      await this._invitationsProxy.open();
      await this._initializeDb(ctx);
    } catch (err) {
      // A failed initialization settles both triggers so waiters observe it instead of pending.
      const error = err instanceof Error ? err : new Error(String(err));
      this._databaseInitialized.throw(error);
      this._initializationComplete.throw(error);
      this._initializationFailed = true;
      this._initializing = false;
      const delay = Math.min(
        INITIALIZATION_RETRY_BASE_MS * 2 ** this._initializationRetries++,
        INITIALIZATION_RETRY_MAX_MS,
      );
      scheduleTask(this._ctx, () => this._retryInitialization(ctx), delay);
      throw err;
    }

    this._initializationRetries = 0;
    this._initialized = true;
    this._initializing = false;
    this._initializationComplete.wake();
    this._stateUpdate.emit(this._currentState);
    this._data.members && this._membersUpdate.emit(this._data.members);
    log('initialized', { space: this.key });
  }

  @synchronized
  private async _retryInitialization(ctx: Context): Promise<void> {
    if (this._initialized || this._initializing || this._data.state !== SpaceState.SPACE_READY) {
      return;
    }
    log('retrying initialization', { space: this.key, attempt: this._initializationRetries });
    await this._initialize(ctx).catch((err) => log.warn('space initialization failed', { space: this.key, err }));
  }

  @trace.span({ showInBrowserTimeline: true })
  private async _initializeDb(ctx: Context): Promise<void> {
    this._databaseOpen = true;

    try {
      const automergeRoot = this._data.pipeline?.directoryUrl;
      if (automergeRoot !== undefined) {
        await this._db.setSpaceRoot(automergeRoot);
      } else {
        log.warn('no automerge root found for space', { spaceId: this.id });
      }
      const seed = this._takeWorkingSet?.(this.id);
      if (seed) {
        this._db.seedWorkingSet(seed);
      }
      await this._db.open(ctx);
    } catch (err) {
      // Left set, a failed open would also block the reopen path, which requires a closed database.
      this._databaseOpen = false;
      throw err;
    }

    log('ready');

    this._databaseInitialized.wake();

    const propertiesAvailable = new Trigger();
    // Set properties document when it's available.
    // NOTE: Emits state update event when properties are first available.
    //   This is needed to ensure reactivity for newly created spaces.
    // TODO(wittjosiah): Transfer subscriptions from cached properties to the new properties object.
    {
      const unsubscribe = this._db.query(Filter.type(SpaceProperties)).subscribe(
        (query) => {
          if (query.results.length === 1) {
            this._properties = query.results[0];
            propertiesAvailable.wake();
            this._stateUpdate.emit(this._currentState);
            scheduleMicroTask(this._ctx, () => {
              unsubscribe();
            });
          }
        },
        { fire: true },
      );
    }
    this._awaitingProperties = true;
    try {
      // A newer root may have arrived while the database was opening.
      await this._applyLatestSpaceRoot();
      await warnAfterTimeout(5_000, 'Finding properties for a space', () =>
        cancelWithContext(this._ctx, propertiesAvailable.wait()),
      );
    } finally {
      this._awaitingProperties = false;
    }
  }

  /**
   * The open database's working set as boot-cache rows; empty until the database is open.
   * @internal
   */
  _exportWorkingSet(options: ExportWorkingSetOptions): WorkingSetRow[] {
    return this._databaseOpen ? this._db.exportWorkingSet(options) : [];
  }

  /**
   * Called by EchoProxy close.
   * @internal Package-private.
   */
  async _destroy(): Promise<void> {
    this._destroyed = true;
    // Initialization can hold the lock until the space properties are found; disposing cancels that wait.
    await Promise.all([this._ctx.dispose(), this._destroyDatabase()]);
  }

  @synchronized
  private async _destroyDatabase(): Promise<void> {
    // Unregistered before anything awaits: a space that returns under the same id gets a new proxy,
    // which constructs its own database straight away.
    const removed = this._echoClient.removeDatabase(this._db);
    await this._reset();
    await removed;
  }

  private async _reset(): Promise<void> {
    log('destroying...');
    await this._ctx.dispose();
    this._ctx = Context.default();
    await this._invitationsProxy.close();
    await this._db.close();
    this._initializationComplete.reset();
    this._databaseInitialized.reset();
    this._initializing = false;
    this._initialized = false;
    this._databaseOpen = false;
    // Dropped with the database it tracked, so the next update re-applies the root rather than
    // matching a cache that outlived it.
    this._appliedSpaceRoot = undefined;
    log('destroyed');
  }

  async open(): Promise<void> {
    await this._openInternal(this._ctx);
  }

  @trace.span({ showInBrowserTimeline: true, op: 'lifecycle' })
  private async _openInternal(ctx: Context): Promise<void> {
    await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.updateSpace',
      { spaceKey: this.key, state: SpaceState.SPACE_ACTIVE },
      { timeout: RPC_TIMEOUT },
    );
  }

  async close(): Promise<void> {
    await this._closeInternal(this._ctx);
  }

  @trace.span({ showInBrowserTimeline: true, op: 'lifecycle' })
  private async _closeInternal(ctx: Context): Promise<void> {
    if (this._databaseOpen) {
      await this._db.flush();
    }
    await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.updateSpace',
      { spaceKey: this.key, state: SpaceState.SPACE_INACTIVE },
      { timeout: RPC_TIMEOUT },
    );
  }

  async delete(): Promise<void> {
    await this._deleteInternal(this._ctx);
  }

  @trace.span({ showInBrowserTimeline: true, op: 'lifecycle' })
  private async _deleteInternal(ctx: Context): Promise<void> {
    if (this._databaseOpen) {
      await this._db.flush();
    }
    await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.updateSpace',
      { spaceKey: this.key, state: SpaceState.SPACE_DELETED },
      { timeout: RPC_TIMEOUT },
    );
  }

  /**
   * Waits until the space is in the ready state, with database initialized.
   */
  async waitUntilReady(): Promise<this> {
    await cancelWithContext(this._ctx, this._initializationComplete.wait());
    return this;
  }

  /**
   * Post a message to the space.
   */
  async postMessage(channel: string, message: JsonObject): Promise<void> {
    await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.postMessage',
      {
        spaceKey: this.key,
        channel,
        message: packJson(message),
      },
      { timeout: RPC_TIMEOUT },
    );
  }

  /**
   * Listen for messages posted to the space.
   */
  listen(channel: string, callback: (message: GossipMessage) => void): ListenHandle {
    const registered = new Trigger();
    const cleanup = subscribeStream(
      this._runtime,
      this._clientServices.rpc['SpacesService.subscribeMessages']({ spaceKey: this.key, channel }),
      {
        onData: (response) => {
          switch (response._tag) {
            case 'Ready':
              registered.wake();
              break;
            case 'Message':
              callback(response.message);
              break;
          }
        },
        onError: (err) => {
          registered.throw(err);
          if (!(err instanceof RpcClosedError)) {
            log.catch(err);
          }
        },
        onClose: () => registered.throw(new RpcClosedError()),
      },
    );
    const ready = registered.wait();
    // Most callers never await readiness; a closed connection is expected and anything else is logged above.
    ready.catch(() => {});
    return Object.assign(
      () => {
        registered.throw(new RpcClosedError());
        cleanup();
      },
      { ready },
    );
  }

  /**
   * Creates a delegated or interactive invitation.
   */
  share(options?: Partial<Invitation>) {
    this._throwIfNotInitialized();
    log('create invitation', options);
    return this._invitationsProxy.share({ ...options, spaceKey: fromPublicKey(this.key), spaceId: this.id });
  }

  async admitContact(contact: Contact, role: SpaceMember_Role = SpaceMember_Role.EDITOR): Promise<void> {
    await runServiceCall(this._runtime, this._clientServices.rpc, 'SpacesService.admitContact', {
      spaceKey: this.key,
      role,
      contact,
    });
  }

  /**
   * Requests member role update.
   */
  updateMemberRole(request: Omit<SpacesService.UpdateMemberRoleRequest, 'spaceKey'>): Promise<void> {
    this._throwIfNotInitialized();
    return runServiceCall(this._runtime, this._clientServices.rpc, 'SpacesService.updateMemberRole', {
      spaceKey: this.key,
      memberKey: request.memberKey,
      newRole: request.newRole,
    });
  }

  /**
   * Implementation method.
   */
  createSnapshot(): Promise<SpaceSnapshot> {
    return todo();
    // return this._serviceProvider.services.SpaceService.createSnapshot({ space_key: this.key });
  }

  private async _removeMember(memberKey: PublicKey): Promise<void> {
    return runServiceCall(this._runtime, this._clientServices.rpc, 'SpacesService.updateMemberRole', {
      spaceKey: this.key,
      memberKey,
      newRole: SpaceMember_Role.REMOVED,
    });
  }

  private async _migrateSpaceRoot(): Promise<string> {
    const { spaceRootUrl } = await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.migrateSpaceRoot',
      { spaceKey: this.key },
      { timeout: SPACE_ROOT_MIGRATION_TIMEOUT },
    );
    // Callers read the migration state off `data`, so resolve only once the update carrying it lands.
    await this._anySpaceUpdate.waitForCondition(() => this._data.spaceRootUrl === spaceRootUrl);
    return spaceRootUrl;
  }

  private async _createEpoch({
    migration,
    automergeRootUrl,
  }: {
    migration?: SpacesService.Migration;
    automergeRootUrl?: string;
  } = {}): Promise<void> {
    await this._createEpochInternal(this._ctx, { migration, automergeRootUrl });
  }

  @trace.span({ showInBrowserTimeline: true, op: 'lifecycle' })
  private async _createEpochInternal(
    ctx: Context,
    {
      migration,
      automergeRootUrl,
    }: {
      migration?: SpacesService.Migration;
      automergeRootUrl?: string;
    } = {},
  ): Promise<void> {
    log('create epoch', { migration, automergeRootUrl });
    const { controlTimeframe } = await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.createEpoch',
      {
        spaceKey: this.key,
        migration,
        automergeRootUrl,
      },
      { timeout: EPOCH_CREATION_TIMEOUT },
    );
    const targetTimeframe = toTimeframe(controlTimeframe);

    if (targetTimeframe) {
      await warnAfterTimeout(5_000, 'Waiting for the created epoch to be applied', () =>
        this._anySpaceUpdate.waitForCondition(() => {
          const currentTimeframe = toTimeframe(this._data.pipeline?.currentControlTimeframe);
          return Timeframe.dependencies(targetTimeframe, currentTimeframe).isEmpty();
        }),
      );
    }
  }

  private async _getCredentials(): Promise<Credential[]> {
    const credentials = await runServiceEffect(
      this._runtime,
      this._clientServices.rpc['SpacesService.queryCredentials']({
        spaceKey: this.key,
        noTail: true,
      }).pipe(EffectStream.runCollect),
      { label: 'SpacesService.queryCredentials' },
    );
    return [...credentials];
  }

  private async _getEpochs(): Promise<SpecificCredential<Epoch>[]> {
    const credentials = await this._getCredentials();
    return credentialsOfType<Epoch>('dxos.halo.credentials.Epoch')(credentials);
  }

  private async _migrate(): Promise<void> {
    await this._createEpoch({
      migration: SpacesService.Migration.enums.MIGRATE_REFERENCES_TO_DXN,
    });

    // Needed to have space root set to be able to make next check.
    await this._databaseInitialized.wait();

    if (this._db.getNumberOfInlineObjects() > 1) {
      await this._createEpoch({
        migration: SpacesService.Migration.enums.FRAGMENT_AUTOMERGE_ROOT,
      });
    }
  }

  private async _setEdgeReplicationPreference(setting: EdgeReplicationSetting): Promise<void> {
    await runServiceCall(
      this._runtime,
      this._clientServices.rpc,
      'SpacesService.updateSpace',
      {
        spaceKey: this.key,
        edgeReplication: setting,
      },
      { timeout: RPC_TIMEOUT },
    );
    // TODO(dmaretskyi): Might cause a race-condition if the property is updated multiple times.
    // Budgeted like the RPC it confirms, because the setting is already committed on the host and this
    // only waits for the local snapshot, queued behind every other space's synchronized
    // `_processSpaceUpdate` — on a cold app with several spaces, convergence exceeds a short deadline.
    await asyncTimeout(
      this._anySpaceUpdate.waitForCondition(() => {
        return this._data.edgeReplication === setting;
      }),
      RPC_TIMEOUT,
      'Waiting for the edge replication preference to converge',
    );
  }

  private async _syncToEdge(opts?: {
    timeout?: number;
    onProgress: (state: SpaceSyncState.PeerState | undefined) => void;
  }): Promise<void> {
    await using ctx = new Context({ parent: this._ctx });

    if (this._data.edgeReplication !== EdgeReplicationSetting.ENABLED) {
      throw new Error('Edge replication is disabled');
    }

    // Drain pending head updates before sampling sync state. `db.flush()` calls
    // `host.flush`, which (a) flushes loaded docs to disk and (b) `runBlocking`s
    // `_onHeadsChangedTask` so any `_afterSave`-recorded heads have propagated into
    // `_collectionSynchronizer`. Without this, `getCollectionSyncState` is eventually
    // consistent and a stream emission may report `{0, 0, 0}` from stale local heads,
    // causing the latch below to resolve prematurely.
    await this._db.flush();

    return await new Promise<void>((resolve, reject) => {
      scheduleTask(
        ctx,
        () => {
          reject(new Error('Timeout syncing to EDGE'));
        },
        opts?.timeout ?? 60_000,
      );

      const checkSyncState = (syncState: SpaceSyncState) => {
        const edgePeer = syncState.peers?.find((state) => isEdgePeerId(state.peerId, this.id));
        if (opts?.onProgress) {
          opts.onProgress(edgePeer);
        }

        if (
          edgePeer &&
          edgePeer.missingOnRemote === 0 &&
          edgePeer.missingOnLocal === 0 &&
          edgePeer.differentDocuments === 0
        ) {
          resolve();
        }
      };

      ctx.onDispose(this._db.subscribeToAutomergeSyncState(ctx, checkSyncState));
      // TODO(dmaretskyi): Still need polling, otherwise this gets stuck.
      scheduleTaskInterval(
        ctx,
        async () => {
          checkSyncState(await this._db.getAutomergeSyncState());
        },
        1_000,
      );

      scheduleMicroTask(ctx, async () => {
        checkSyncState(await this._db.getAutomergeSyncState());
      });
    });
  }

  private _throwIfNotInitialized(): void {
    if (!this._initialized) {
      throw new Error('Space is not initialized.');
    }
  }

  private async _export(options?: ExportSpaceOptions): Promise<SpacesService.SpaceArchive> {
    await this._db.flush();
    const { archive } = await runServiceCall(this._runtime, this._clientServices.rpc, 'SpacesService.exportSpace', {
      spaceId: this.id,
      format: options?.format ?? SpacesService.SpaceArchiveFormat.enums.BINARY,
      ...(options?.feedIds ? { feedIds: [...options.feedIds] } : {}),
    });
    return archive;
  }
}

const shouldUpdate = (prev: SpaceData, next: SpaceData) => {
  return prev.state !== next.state;
};

const shouldPipelineUpdate = (prev: SpaceData, next: SpaceData) => {
  return !isEqualWith(prev.pipeline, next.pipeline, loadashEqualityFn);
};

const shouldMembersUpdate = (prev: SpaceMember[] | undefined, next: SpaceMember[] | undefined) => {
  if (!next) {
    return false;
  }

  return !isEqualWith(prev, next, loadashEqualityFn);
};
