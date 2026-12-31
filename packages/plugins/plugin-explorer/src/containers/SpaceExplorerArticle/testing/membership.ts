//
// Copyright 2026 DXOS.org
//

// Who is in a group, where a member of a group is an actor or another group.

import * as Effect from 'effect/Effect';

import { Check, type Grant, type Principal } from '@dxos/permission';

/** A collection of actors and of other groups, as far as membership goes. */
export type Membership = {
  id: string;
  /** What a grant to the whole group is made out to. */
  principal: Principal.Principal;
  /** Actor ids and group ids. */
  members: readonly string[];
};

/**
 * Every group that an actor or a group is in, directly or through other groups, each with the shortest way there: the
 * group it is a direct member of first, and the group itself last. A group in a cycle is not in itself.
 */
export const pathsFrom = (groups: readonly Membership[], id: string): ReadonlyMap<string, readonly string[]> => {
  const paths = new Map<string, readonly string[]>();
  const queue: { id: string; path: readonly string[] }[] = [{ id, path: [] }];
  for (const next of queue) {
    for (const group of groups) {
      if (group.id !== id && !paths.has(group.id) && group.members.includes(next.id)) {
        const path = [...next.path, group.id];
        paths.set(group.id, path);
        queue.push({ id: group.id, path });
      }
    }
  }
  return paths;
};

/** The ids of the actors in a group and in the groups inside it, each once. */
export const actorsIn = (groups: readonly Membership[], id: string): string[] => {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const reached = new Set([id]);
  // A set gives what is added while it is walked, and nothing twice, so a cycle ends.
  for (const next of reached) {
    byId.get(next)?.members.forEach((member) => reached.add(member));
  }
  return [...reached].filter((member) => !byId.has(member));
};

export type GroupSourceOptions = {
  grants: readonly Grant.Grant[];
  groups: readonly Membership[];
  actors: readonly { id: string; principal: Principal.Principal }[];
};

/**
 * A grant source in which a grant to a group is held by all in it. The package's check knows members of spaces alone,
 * so the source gives it the grants of a principal's groups along with the principal's own.
 */
export const groupSource = ({ grants, groups, actors }: GroupSourceOptions): Check.GrantSource => {
  const base = Check.fromGrants({ grants });
  const principals = new Map(groups.map(({ id, principal }) => [id, principal]));
  const groupPrincipals = new Set(principals.values());
  const holders = new Map(
    actors.map(({ id, principal }): [Principal.Principal, ReadonlySet<Principal.Principal>] => [
      principal,
      new Set([principal, ...[...pathsFrom(groups, id).keys()].flatMap((group) => principals.get(group) ?? [])]),
    ]),
  );
  const held = new Map(
    [...holders].map(([principal, audiences]) => [principal, grants.filter(({ audience }) => audiences.has(audience))]),
  );
  return {
    ...base,
    grantsFor: (audience) => {
      const found = held.get(audience);
      return found ? Effect.succeed(found) : base.grantsFor(audience);
    },
    // The check asks this of the signer for a space alone, so a grant that a member made out of a group's is judged here.
    isRevoked: (id) =>
      base
        .get(id)
        .pipe(
          Effect.map(
            (grant) =>
              grant !== undefined &&
              groupPrincipals.has(grant.issuer) &&
              !(grant.signer && holders.get(grant.signer.did)?.has(grant.issuer)),
          ),
        ),
  };
};
