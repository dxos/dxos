//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';
import type { ComponentType } from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import type * as PluginManager from '@dxos/app-framework/PluginManager';
import { type Space } from '@dxos/client/echo';
import type * as Operation from '@dxos/compute/Operation';
import { type Collection, type Database, type Obj, type Type } from '@dxos/echo';
import * as KvsStore from '@dxos/effect/KvsStore';
import { type Label } from '@dxos/ui-types/translations';
import type * as Position from '@dxos/util/Position';

import { type SpaceDashboard } from '#dashboard';

import { SpaceNamespace } from '../namespace.ts';
import * as Settings from './Settings.ts';
import * as SpaceEvents from './SpaceEvents.ts';
import * as SpaceSchema from './SpaceSchema.ts';

export const SettingsAtom = Capability.makeSingleton<Atom.Writable<Settings.Settings>>()(
  `${SpaceNamespace.key}.capability.settings`,
);

/** Schema for persisted space plugin state. */
export const StateSchema = Schema.Struct({
  spaceNames: Schema.Record(Schema.String, Schema.String),
  enabledEdgeReplication: Schema.Boolean,
  /** Presence lists show a row per session rather than per person. */
  showSessions: Schema.optional(Schema.Boolean),
}).mapFields(Struct.map(Schema.mutableKey));

export type SpaceState = Schema.Schema.Type<typeof StateSchema>;

/** Persisted state (stored in KVS/localStorage). */
export const State = Capability.makeSingleton<Atom.Writable<SpaceState>>()(`${SpaceNamespace.key}.capability.state`);

/**
 * A proposed merge awaiting confirmation. `preview` is detached (never added to the database),
 * so abandoning the review writes nothing. Keyed by the type article's URI so the companion
 * only shows a preview raised by the plank it is companion to.
 */
export type MergePreview = {
  typeUri: string;
  typename: string;
  objectIds: string[];
  preview: Obj.Unknown;
};

/** Ephemeral space plugin state (not persisted). */
export type SpaceEphemeralState = {
  sdkMigrationRunning: Record<string, boolean>;
  navigableCollections: boolean;
  /** Sessions viewing each object, keyed by the object's EID, the peer's hex identity key, then the session id. */
  viewersByObject: Record<string, Record<string, Record<string, SpaceSchema.ObjectViewerProps>>>;
  /** Each peer session's deck as it last reported it, keyed by space id, the peer's hex identity key, then the session id. */
  peerDecks: Record<string, Record<string, Record<string, SpaceSchema.PeerDeck>>>;
  mergePreview: MergePreview | undefined;
  /** This session's id in its presence messages and follow pointer: one per running app, so peers tell its tabs apart. */
  sessionId: string;
  /** The spaces in which some session follows this one. */
  followedSpaces: readonly string[];
  /** Whom each peer session follows, keyed by space id, the peer's hex identity key, then the session id. */
  peerFollowing: Record<string, Record<string, Record<string, Omit<SpaceSchema.FollowTarget, 'spaceId'>>>>;
  /** The peer this session follows; `paused` while they view something this session cannot open. */
  following: (SpaceSchema.FollowTarget & { paused?: boolean }) | undefined;
  /** Bumped when a merge commits, so an open duplicates review knows to rescan. */
  lastMergeAt: number | undefined;
};

/** An empty {@link SpaceEphemeralState} for the running app `sessionId`, kept alive so it never resets. */
export const makeEphemeralState = (sessionId: string): Atom.Writable<SpaceEphemeralState> =>
  Atom.make<SpaceEphemeralState>({
    sdkMigrationRunning: {},
    navigableCollections: false,
    viewersByObject: {},
    peerDecks: {},
    mergePreview: undefined,
    following: undefined,
    sessionId,
    followedSpaces: [],
    peerFollowing: {},
    lastMergeAt: undefined,
  }).pipe(Atom.keepAlive);

/** Transient/ephemeral state (not persisted). */
export const EphemeralState = Capability.makeSingleton<Atom.Writable<SpaceEphemeralState>>()(
  `${SpaceNamespace.key}.capability.ephemeralState`,
);

/**
 * The active space projected for peripheral displays (Stream Deck, LaMetric).
 *
 * Contributed here rather than by each device plugin so that one set of queries serves every
 * attached device, and so that `plugin-space` needs no knowledge of what is attached: it publishes
 * facts, and slot counts, truncation and icon resolution stay with the hardware that has them.
 */
export const Dashboard = Capability.makeSingleton<Atom.Atom<SpaceDashboard>>()(
  `${SpaceNamespace.key}.capability.dashboard`,
);

/**
 * The default space as created by identity setup, so first-run seeding can order itself after it.
 *
 * Contributed only by `IdentityCreated`, so it is absent on every boot that does not create an
 * identity, and it holds the space as created rather than the live designation. Anything asking
 * "which space is the default right now" must use `AppSpace.getDefaultSpace`, which reads the
 * designation the user can change in settings.
 */
export const DefaultSpace = Capability.makeSingleton<Space>()(`${SpaceNamespace.key}.capability.defaultSpace`);

export type SettingsSection = { id: string; label: Label; position?: Position.Position };
export const SettingsSection = Capability.makeSingleton<SettingsSection>()(
  `${SpaceNamespace.key}.capability.settingsSection`,
);

export type OnCreateSpace = (params: {
  space: Space;
  isDefault: boolean;
  rootCollection: Collection.Collection;
}) => Effect.Effect<void, Error, Operation.Service>;
export const OnCreateSpace = Capability.make<OnCreateSpace>()(`${SpaceNamespace.key}.capability.onSpaceCreated`);

export type OnTypeAdded = (params: {
  db: Database.Database;
  type: Type.AnyEntity;
  // TODO(wittjosiah): This is leaky.
  show?: boolean;
}) => Effect.Effect<void, Error, Operation.Service>;
export const OnTypeAdded = Capability.make<OnTypeAdded>()(`${SpaceNamespace.key}.capability.onTypeAdded`);

/**
 * Tells the plugins a type was added (plugin-table makes a table for it). Activation first, since it is
 * what makes a lazy module contribute its `OnTypeAdded` callback.
 */
export const notifyTypeAdded = Effect.fnUntraced(function* (
  managers: { plugins: PluginManager.PluginManager; capabilities: CapabilityManager.CapabilityManager },
  params: Parameters<OnTypeAdded>[0],
) {
  yield* managers.plugins.activate(SpaceEvents.TypeAdded);
  const callbacks = managers.capabilities.getAll(OnTypeAdded);
  yield* Effect.all(
    callbacks.map((callback) => callback(params)),
    { concurrency: 'unbounded' },
  );
});

// TODO(wittjosiah): Replace with migrations, this is not a sustainable solution.
export type HandleRepair = (params: { space: Space; isDefault: boolean }) => Promise<void>;
export const Repair = Capability.makeSingleton<HandleRepair>()(`${SpaceNamespace.key}.capability.repair`);

/** Typed creation entry contributed per typename by plugins that support creating objects. */
export type CreateObjectEntry = Readonly<{
  id: string;
  createObject: SpaceSchema.CreateObject;
  /**
   * Effect Schema describing the create form inputs. To use a `Type.Type`
   * entity as the form schema, extract its schema first via `Type.getSchema(...)`.
   */
  inputSchema?: Schema.Codec<any, any>;
  /**
   * Optional custom React panel rendered in place of the default `inputSchema` form.
   * Lets a plugin own the entire post-typename-selection flow (e.g. multi-stage forms).
   * `onCreateObject` receives the collected data and triggers the same submit flow.
   */
  customPanel?: ComponentType<CreateObjectCustomPanelProps>;
}>;
export const CreateObjectEntry = Capability.make<CreateObjectEntry>()(`${SpaceNamespace.key}.capability.createObject`);

/**
 * The identity rule for a type — how to key an object for duplicate detection and how to merge
 * two of them. Plugins that own a type contribute one (e.g. plugin-crm for Person); the type
 * article only offers its Duplicates tab for types that have one.
 */
export const IdentitySpec = Capability.make<import('@dxos/extractor').IdentitySpec<any>>()(
  `${SpaceNamespace.key}.capability.identitySpec`,
);

/** Props passed to a `CreateObjectEntry.customPanel`. */
export type CreateObjectCustomPanelProps = {
  target: Database.Database | Obj.Unknown;
  initialFormValues?: Record<string, any>;
  onCreateObject: (data: Record<string, any>) => void | Promise<void>;
  /** Abandons the create (closes the dialog); panels render it as their Cancel action. */
  onCancel?: () => void;
};

/**
 * The ids and type URIs of the objects a plank was opened on that the type of the object does not list, such as a row of a mount
 * beyond its first page, by space; the database subtree reads each by its id, after a reload too.
 */
export const openedObjects = Atom.family((spaceId: string) =>
  KvsStore.make({
    key: `${SpaceNamespace.key}.opened.${spaceId}`,
    schema: Schema.Struct({ objects: Schema.Array(Schema.Struct({ id: Schema.String, type: Schema.String })) }),
    defaultValue: () => ({ objects: [] }),
  }),
);
