//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { IdentityDid, SpaceId } from '@dxos/keys';

import { type SpaceError } from './errors.ts';
import * as Invitation from './Invitation.ts';

/**
 * Capability level granted to a space member, matching the Keyhive `Access` enum. Ordered; each
 * implies the previous: `pull` < `read` < `edit` < `admin`. Replaces the legacy
 * `SpaceMember.Role` enum.
 */
export const Access = Schema.Literals(['pull', 'read', 'edit', 'admin']);
export type Access = typeof Access.Type;

/**
 * Lifecycle state of a space. Replaces the legacy `SpaceState` protobuf enum (subset relevant to
 * consumers).
 */
export const State = Schema.Literals(['inactive', 'closed', 'ready']);
export type State = typeof State.Type;

/**
 * Who may join a space. Replaces the legacy `MembershipPolicy` protobuf enum: `invite` admits
 * members via invitation only; `locked` admits no new members.
 */
export const MembershipPolicy = Schema.Literals(['invite', 'locked']);
export type MembershipPolicy = typeof MembershipPolicy.Type;

/**
 * Whether a space replicates through EDGE. Replaces the legacy `EdgeReplicationSetting` protobuf
 * enum.
 */
export const EdgeReplication = Schema.Literals(['disabled', 'enabled']);
export type EdgeReplication = typeof EdgeReplication.Type;

/**
 * A space membership entry. Membership (HALO) only — liveness/presence is a separate concern
 * (see API_AUDIT.md §3.6).
 */
export const Member = Schema.Struct({
  /** DID of the member identity, when known. */
  did: Schema.optional(IdentityDid),
  /** Hex-encoded identity key of the member, for avatar/presence keying. */
  identityKey: Schema.optional(Schema.String),
  displayName: Schema.optional(Schema.String),
  /** Arbitrary profile metadata (e.g. avatar emoji, hue). */
  data: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  role: Access,
  /** Whether the member is currently online. */
  online: Schema.Boolean,
});
export type Member = typeof Member.Type;

/**
 * Public view of a space. A plain snapshot — database access stays on the ECHO `Database`
 * service keyed by {@link SpaceId}, not on this value.
 */
export const Info = Schema.Struct({
  id: SpaceId,
  name: Schema.optional(Schema.String),
  state: State,
});
export type Info = typeof Info.Type;

/**
 * A serialized space archive (export/import payload).
 */
export type Archive = {
  readonly filename: string;
  readonly contents: Uint8Array;
};

export type CreateOptions = {
  readonly name?: string;
  /** Color of the space in Composer, a hue name (e.g. `amber`). */
  readonly hue?: string;
  /** Icon of the space in Composer, a Phosphor icon name (e.g. `house`); Composer renders `ph--<icon>--regular`. */
  readonly icon?: string;
  /** Tags applied to the new space. */
  readonly tags?: readonly string[];
  /** Who may join the space (defaults to `invite`). */
  readonly membershipPolicy?: MembershipPolicy;
};

/**
 * Space management and membership, plus space invitations. `share`/`join` construct
 * {@link Invitation.Flow}s driven through the {@link Invitation} flow verbs; `invitations`
 * observes the active (host-created) space-invitation flows.
 */
/**
 * The service shape backing {@link Service}. Named (rather than inline in the `Context.Tag`) so
 * consumers referencing it — e.g. a capability typed `Context.Service.Shape<typeof Space.Service>` — name
 * it portably instead of expanding its structure and leaking the transitive {@link Invitation}
 * types into their declaration emit (TS2883).
 */
export interface ServiceApi {
  /**
   * All spaces known to the local identity as a stream that emits the current set immediately
   * on subscription. Take the first element for a one-shot read; subscribe for updates.
   */
  readonly spaces: Stream.Stream<readonly Info[]>;
  /** Resolve a space by id. */
  readonly get: (id: SpaceId) => Effect.Effect<Option.Option<Info>>;
  /** Create a new space. */
  readonly create: (options?: CreateOptions) => Effect.Effect<Info, SpaceError>;
  /** Delete a space; the deletion replicates to the identity's other devices. */
  readonly delete: (id: SpaceId) => Effect.Effect<void, SpaceError>;
  /** Resolve once the space has reached the `ready` state. */
  readonly waitReady: (id: SpaceId) => Effect.Effect<void, SpaceError>;
  /** Enable or disable EDGE replication for a space. */
  readonly setEdgeReplication: (id: SpaceId, setting: EdgeReplication) => Effect.Effect<void, SpaceError>;
  /** A space's membership; emits the current set immediately, then on join/leave/role/presence. */
  readonly members: (id: SpaceId) => Stream.Stream<readonly Member[]>;
  /** Change a member's access level (Keyhive delegation). */
  readonly updateMemberRole: (id: SpaceId, subject: IdentityDid, role: Access) => Effect.Effect<void, SpaceError>;
  /** Remove a member (Keyhive revocation). */
  readonly removeMember: (id: SpaceId, subject: IdentityDid) => Effect.Effect<void, SpaceError>;
  /** Initiate a space invitation (host side). */
  readonly share: (id: SpaceId, options?: Invitation.ShareOptions) => Effect.Effect<Invitation.Flow, SpaceError>;
  /** Redeem a space-invitation code (guest side). */
  readonly join: (code: string) => Effect.Effect<Invitation.Flow, SpaceError>;
  /** A space's active (host-created) invitation flows; emits the current set immediately. */
  readonly invitations: (id: SpaceId) => Stream.Stream<readonly Invitation.Flow[]>;
  /** Export a space to an archive. */
  readonly export: (id: SpaceId) => Effect.Effect<Archive, SpaceError>;
  /** Import a space from an archive. */
  readonly import: (archive: Archive, options?: { tags?: readonly string[] }) => Effect.Effect<Info, SpaceError>;
}

export class Service extends Context.Service<Service, ServiceApi>()('@dxos/halo/Space') {}

/** All spaces as a current-value stream (requires {@link Service}). */
export const spaces: Stream.Stream<readonly Info[], never, Service> = Stream.unwrap(
  Effect.map(Service, (service) => service.spaces),
);

/** Resolve a space by id (requires {@link Service}). */
export const get = (id: SpaceId): Effect.Effect<Option.Option<Info>, never, Service> =>
  Effect.flatMap(Service, (service) => service.get(id));

/** Create a new space (requires {@link Service}). */
export const create = (options?: CreateOptions): Effect.Effect<Info, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.create(options));

/** Delete a space (requires {@link Service}). */
export const deleteSpace = (id: SpaceId): Effect.Effect<void, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.delete(id));

/** Resolve once the space is ready (requires {@link Service}). */
export const waitReady = (id: SpaceId): Effect.Effect<void, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.waitReady(id));

/** Enable or disable EDGE replication for a space (requires {@link Service}). */
export const setEdgeReplication = (id: SpaceId, setting: EdgeReplication): Effect.Effect<void, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.setEdgeReplication(id, setting));

/** A space's membership as a current-value stream (requires {@link Service}). */
export const members = (id: SpaceId): Stream.Stream<readonly Member[], never, Service> =>
  Stream.unwrap(Effect.map(Service, (service) => service.members(id)));

/** Change a member's access level (requires {@link Service}). */
export const updateMemberRole = (
  id: SpaceId,
  subject: IdentityDid,
  role: Access,
): Effect.Effect<void, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.updateMemberRole(id, subject, role));

/** Remove a member (requires {@link Service}). */
export const removeMember = (id: SpaceId, subject: IdentityDid): Effect.Effect<void, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.removeMember(id, subject));

/** Initiate a space invitation (requires {@link Service}). */
export const share = (
  id: SpaceId,
  options?: Invitation.ShareOptions,
): Effect.Effect<Invitation.Flow, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.share(id, options));

/** Redeem a space-invitation code (requires {@link Service}). */
export const join = (code: string): Effect.Effect<Invitation.Flow, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.join(code));

/** A space's active invitation flows as a current-value stream (requires {@link Service}). */
export const invitations = (id: SpaceId): Stream.Stream<readonly Invitation.Flow[], never, Service> =>
  Stream.unwrap(Effect.map(Service, (service) => service.invitations(id)));

/** Export a space to an archive (requires {@link Service}). */
export const exportSpace = (id: SpaceId): Effect.Effect<Archive, SpaceError, Service> =>
  Effect.flatMap(Service, (service) => service.export(id));

/** Import a space from an archive (requires {@link Service}). */
export const importSpace = (
  archive: Archive,
  options?: { tags?: readonly string[] },
): Effect.Effect<Info, SpaceError, Service> => Effect.flatMap(Service, (service) => service.import(archive, options));
