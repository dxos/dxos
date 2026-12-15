//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Stream from 'effect/Stream';

import { type Client } from '@dxos/client';
import { type Space as ClientSpace, SpaceState } from '@dxos/client/echo';
import { Space as HaloSpace, SpaceError } from '@dxos/halo';
import { IdentityDid, type SpaceId } from '@dxos/keys';
import { requirePublicKey, toPublicKey } from '@dxos/protocols/buf';
import { type SpaceMember } from '@dxos/protocols/buf/dxos/client/services_pb';
import { EdgeReplicationSetting } from '@dxos/protocols/buf/dxos/echo/metadata_pb';
import { MembershipPolicy } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { SpaceMember_Role } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { SpacesService } from '@dxos/protocols/rpc';

import {
  fromAccess,
  isOnline,
  makeFlow,
  streamFromClientObservable,
  streamFromObservable,
  toAccess,
  toShareOptions,
} from './util.ts';

const toState = (state: SpaceState): HaloSpace.State => {
  switch (state) {
    case SpaceState.SPACE_READY:
      return 'ready';
    case SpaceState.SPACE_CLOSED:
      return 'closed';
    default:
      return 'inactive';
  }
};

const toSpaceInfo = (space: ClientSpace): HaloSpace.Info => ({
  id: space.id,
  name: space.state.get() === SpaceState.SPACE_READY ? space.properties.name : undefined,
  state: toState(space.state.get()),
});

const toMembers = (members: readonly SpaceMember[]): HaloSpace.Member[] =>
  members.flatMap((member) => {
    const role = toAccess(member.role);
    if (role === undefined) {
      // Skip removed members.
      return [];
    }
    return [
      {
        did: member.identity?.did !== undefined ? IdentityDid.make(member.identity.did) : undefined,
        identityKey: toPublicKey(member.identity?.identityKey)?.toHex(),
        displayName: member.identity?.profile?.displayName,
        data: member.identity?.profile?.data,
        role,
        online: isOnline(member),
      },
    ];
  });

const toMembershipPolicy = (policy: HaloSpace.MembershipPolicy): MembershipPolicy =>
  policy === 'locked' ? MembershipPolicy.LOCKED : MembershipPolicy.INVITE;

const toEdgeReplicationSetting = (setting: HaloSpace.EdgeReplication): EdgeReplicationSetting =>
  setting === 'enabled' ? EdgeReplicationSetting.ENABLED : EdgeReplicationSetting.DISABLED;

const resolveSpace = (client: Client, id: SpaceId): ClientSpace => {
  const space = client.spaces.get(id);
  if (!space) {
    throw new Error(`Space not found: ${id}`);
  }
  return space;
};

// The HALO API addresses members by DID; the legacy proxy needs the identity key, resolved here
// from the materialized membership.
const setMemberRole = async (
  client: Client,
  id: SpaceId,
  subject: IdentityDid,
  newRole: SpaceMember_Role,
): Promise<void> => {
  const space = resolveSpace(client, id);
  const member = space.members.get().find((entry) => entry.identity?.did === subject);
  const memberKey = member?.identity?.identityKey;
  if (!memberKey) {
    throw new Error(`Member not found: ${subject}`);
  }
  await space.updateMemberRole({ memberKey: requirePublicKey(memberKey), newRole });
};

/**
 * Builds the {@link HaloSpace.Service} implementation over a client's `spaces` proxy.
 */
export const makeSpaceService = (client: Client): Context.Service.Shape<typeof HaloSpace.Service> => ({
  spaces: streamFromClientObservable(client, () => client.spaces).pipe(
    Stream.map((spaces) => (spaces ?? []).map(toSpaceInfo)),
  ),

  get: (id) =>
    Effect.sync(() => {
      // Pre-initialization none means "unknown", not "no such space" — reactive consumers get
      // the true reading from the `spaces` stream once initialization completes.
      if (!client.initialized) {
        return Option.none();
      }
      const space = client.spaces.get(id);
      return space ? Option.some(toSpaceInfo(space)) : Option.none();
    }),

  create: (options) =>
    Effect.tryPromise({
      try: async () => {
        const createOptions: { tags?: string[]; membershipPolicy?: MembershipPolicy } = {};
        if (options?.tags !== undefined) {
          createOptions.tags = [...options.tags];
        }
        if (options?.membershipPolicy !== undefined) {
          createOptions.membershipPolicy = toMembershipPolicy(options.membershipPolicy);
        }
        const properties = {
          ...(options?.name !== undefined ? { name: options.name } : {}),
          ...(options?.hue !== undefined ? { hue: options.hue } : {}),
          ...(options?.icon !== undefined ? { icon: options.icon } : {}),
        };
        return toSpaceInfo(await client.spaces.create(properties, createOptions));
      },
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  delete: (id) =>
    Effect.tryPromise({
      try: () => resolveSpace(client, id).delete(),
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  waitReady: (id) =>
    Effect.tryPromise({
      try: async () => {
        await resolveSpace(client, id).waitUntilReady();
      },
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  setEdgeReplication: (id, setting) =>
    Effect.tryPromise({
      try: async () => {
        await resolveSpace(client, id).internal.setEdgeReplicationPreference(toEdgeReplicationSetting(setting));
      },
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  members: (id) =>
    Stream.unwrap(
      Effect.promise(() => client.waitUntilInitialized()).pipe(
        Effect.map(() => {
          const space = client.spaces.get(id);
          return space ? streamFromObservable(space.members).pipe(Stream.map(toMembers)) : Stream.empty;
        }),
      ),
    ),

  updateMemberRole: (id, subject, role) =>
    Effect.tryPromise({
      try: async () => {
        const newRole = fromAccess(role);
        if (newRole === undefined) {
          throw new Error(`No legacy role for access level: ${role}`);
        }
        await setMemberRole(client, id, subject, newRole);
      },
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  removeMember: (id, subject) =>
    Effect.tryPromise({
      try: () => setMemberRole(client, id, subject, SpaceMember_Role.REMOVED),
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  share: (id, options) =>
    Effect.try({
      try: () => makeFlow(resolveSpace(client, id).share(toShareOptions(options)), 'space'),
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  join: (code) =>
    Effect.try({
      try: () => makeFlow(client.spaces.join(code), 'space'),
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  invitations: (id) =>
    Stream.unwrap(
      Effect.promise(() => client.waitUntilInitialized()).pipe(
        Effect.map(() => {
          const space = client.spaces.get(id);
          return space
            ? streamFromObservable(space.invitations).pipe(
                Stream.map((invitations) => invitations.map((invitation) => makeFlow(invitation, 'space'))),
              )
            : Stream.empty;
        }),
      ),
    ),

  export: (id) =>
    Effect.tryPromise({
      try: async () => {
        const archive = await resolveSpace(client, id).internal.export();
        return { filename: archive.filename, contents: archive.contents };
      },
      catch: (error) => new SpaceError({ context: { error } }),
    }),

  import: (archive, options) =>
    Effect.tryPromise({
      try: async () => {
        const format = archive.filename.endsWith('.json')
          ? SpacesService.SpaceArchiveFormat.enums.JSON
          : SpacesService.SpaceArchiveFormat.enums.BINARY;
        const space = await client.spaces.import(
          { filename: archive.filename, contents: archive.contents, format },
          options?.tags !== undefined ? { tags: [...options.tags] } : undefined,
        );
        return toSpaceInfo(space);
      },
      catch: (error) => new SpaceError({ context: { error } }),
    }),
});

/**
 * Layer providing {@link HaloSpace.Service} backed by the given client.
 */
export const layerSpace = (client: Client): Layer.Layer<HaloSpace.Service> =>
  Layer.succeed(HaloSpace.Service, makeSpaceService(client));
