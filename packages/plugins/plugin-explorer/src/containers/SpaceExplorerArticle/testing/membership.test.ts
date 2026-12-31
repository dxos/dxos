//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { Check, Grant, Permission, Principal, Requirement, Subject } from '@dxos/permission';

import { type Membership, actorsIn, groupSource, pathsFrom } from './membership.ts';

const group = (id: string, members: readonly string[]): Membership => ({
  id,
  principal: Principal.make(`group://example.com/${id}`),
  members,
});

const actor = (id: string) => ({ id, principal: Principal.identity(`did:halo:${id.toUpperCase()}`) });

const [ann, bob, cam] = [actor('ann'), actor('bob'), actor('cam')];
const ACTORS = [ann, bob, cam];

const Read = Permission.define({ command: '/data/read', name: 'Read' });
const requirement = Requirement.make(Read, { subject: Requirement.arg('subject') });
const REPO = 'REPO';
const permissions = [Permission.make({ subject: Subject.space(REPO), command: Read.command })];

const toGroup = ({ principal }: Membership) =>
  EffectEx.runPromise(Grant.make({ issuer: Principal.space(REPO), audience: principal, permissions, delegable: true }));

const allows = (source: Check.GrantSource, principal: Principal.Principal) =>
  Check.isAllowed(
    Effect.runSync(Check.check({ principal, requirement, args: { subject: Subject.space(REPO) }, source })),
  );

describe('membership', () => {
  const team = group('team', ['ann']);
  const company = group('company', ['team', 'bob']);
  const repo = group('repo', ['company']);

  test('a member of a group in a group is in both, by a path from the inner one', ({ expect }) => {
    const groups = [repo, company, team];
    expect([...pathsFrom(groups, 'ann')]).toEqual([
      ['team', ['team']],
      ['company', ['team', 'company']],
      ['repo', ['team', 'company', 'repo']],
    ]);
    expect([...pathsFrom(groups, 'team').keys()]).toEqual(['company', 'repo']);
    expect(actorsIn(groups, 'repo').sort()).toEqual(['ann', 'bob']);
  });

  test('of two ways into a group the shorter is given, and an actor in it twice is counted once', ({ expect }) => {
    const direct = group('repo', ['company', 'ann']);
    const groups = [team, company, direct];
    expect(pathsFrom(groups, 'ann').get('repo')).toEqual(['repo']);
    expect(actorsIn(groups, 'repo').sort()).toEqual(['ann', 'bob']);
  });

  test('groups in a cycle end, and share their actors', ({ expect }) => {
    const groups = [group('a', ['c', 'ann']), group('b', ['a']), group('c', ['b', 'bob'])];
    expect([...pathsFrom(groups, 'ann').keys()]).toEqual(['a', 'b', 'c']);
    expect([...pathsFrom(groups, 'a').keys()]).toEqual(['b', 'c']);
    expect(actorsIn(groups, 'b').sort()).toEqual(['ann', 'bob']);
    expect([...pathsFrom([group('self', ['self', 'ann'])], 'self')]).toEqual([]);
  });
});

describe('a grant to a group', () => {
  test('is held by each actor in it at any depth, and by no other', async ({ expect }) => {
    const team = group('team', ['ann']);
    const repo = group('repo', ['team', 'bob']);
    const source = groupSource({ grants: [await toGroup(repo)], groups: [team, repo], actors: ACTORS });
    expect(ACTORS.filter(({ principal }) => allows(source, principal))).toEqual([ann, bob]);
  });

  test('to an outer group is held in the inner one, and not the other way round', async ({ expect }) => {
    const team = group('team', ['ann']);
    const repo = group('repo', ['team', 'bob']);
    const source = groupSource({ grants: [await toGroup(team)], groups: [team, repo], actors: ACTORS });
    expect(ACTORS.filter(({ principal }) => allows(source, principal))).toEqual([ann]);
  });

  test('is decided where the groups are in a cycle', async ({ expect }) => {
    const [left, right] = [group('left', ['right', 'ann']), group('right', ['left', 'bob'])];
    const source = groupSource({ grants: [await toGroup(left)], groups: [left, right], actors: ACTORS });
    expect(ACTORS.filter(({ principal }) => allows(source, principal))).toEqual([ann, bob]);
  });

  test('is lent on by a member, for as long as that member is in the group', async ({ expect }) => {
    const inside = group('repo', ['ann']);
    const root = await toGroup(inside);
    const lend = (signer?: typeof ann) =>
      EffectEx.runPromise(
        Grant.attenuate(
          [root],
          { audience: cam.principal, permissions },
          signer && { signer: { did: signer.principal, role: 'member' } },
        ),
      );
    const [lent, unsigned] = [await lend(ann), await lend()];
    const sourceOf = (repo: Membership, grant: Grant.Grant) =>
      groupSource({ grants: [root, grant], groups: [repo], actors: ACTORS });
    expect(allows(sourceOf(inside, lent), cam.principal)).toBe(true);
    expect(allows(sourceOf(group('repo', ['bob']), lent), cam.principal)).toBe(false);
    expect(allows(sourceOf(inside, unsigned), cam.principal)).toBe(false);
  });
});
