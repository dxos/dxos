//
// Copyright 2026 DXOS.org
//

// The actors of Alien Labs, what its systems grant access to, and the grants that go to one actor alone.

import * as Effect from 'effect/Effect';

import { Type } from '@dxos/echo';
import { type Grant, type Permission, Principal } from '@dxos/permission';
import { Person } from '@dxos/types';

import { ReadData, ReadFacet, ReadObject } from '../access.ts';
import { type Actor, CALLS, GRAPH, type Halo, type Resource } from '../workspace.ts';
import {
  CRM_PIPELINES,
  DIRECTORY_PEOPLE,
  GITHUB_ORGS,
  GITHUB_REPOSITORIES,
  LINEAR_TEAMS,
  SLACK_CHANNELS,
} from './data.ts';
import { ACCESS, GROUPS } from './halo.ts';
import { DIRECTORY_SOURCE } from './mounts.ts';
import { SERVICES } from './operations.ts';
import { Compensation, Team } from './types.ts';

const PERSON = Type.getTypename(Person.Person);
const TEAM = Type.getTypename(Team);

const STAFF = 'directory:staff';
const HR = 'directory:hr';

const resource = (id: string, name: string, system: string): Resource => ({ id, name, system });

export const RESOURCES: readonly Resource[] = [
  resource(GRAPH, 'Alien Labs graph', 'graph'),
  // Read type by type, so that a table added to it later is not read by default.
  { ...resource(STAFF, 'Staff directory', 'directory'), types: [PERSON, TEAM] },
  resource(HR, 'Payroll', 'directory'),
  ...GITHUB_ORGS.map(({ login, name }) => resource(`github:org:${login}`, `${name} organization`, 'github')),
  resource('github:users', 'GitHub members', 'github'),
  ...GITHUB_REPOSITORIES.map(({ id, orgLogin, name }) =>
    resource(`github:repo:${id}`, `${orgLogin}/${name}`, 'github'),
  ),
  resource('linear:users', 'Linear members', 'linear'),
  ...LINEAR_TEAMS.map(({ id, key, name }) => resource(`linear:team:${id}`, `${key} · ${name}`, 'linear')),
  resource('slack:users', 'Slack members', 'slack'),
  ...SLACK_CHANNELS.map(({ id, name }) => resource(`slack:channel:${id}`, `#${name}`, 'slack')),
  resource('crm:users', 'CRM users', 'crm'),
  resource('crm:accounts', 'Companies and contacts', 'crm'),
  ...CRM_PIPELINES.map(({ id, name }) => resource(`crm:pipeline:${id}`, `${name} pipeline`, 'crm')),
];

const identityOf = (id: string): Principal.Principal =>
  Principal.identity(`did:halo:${id.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`);

const AGENT = 'agent_dario';
const GITHUB_SYNC = 'service_github_sync';
const PAYROLL = 'service_payroll';

export const ACTORS: readonly Actor[] = [
  ...DIRECTORY_PEOPLE.map(({ id, fullName, title }): Actor => ({
    id,
    name: fullName,
    kind: 'person',
    title,
    principal: identityOf(id),
  })),
  {
    id: AGENT,
    name: "Dario's agent",
    kind: 'agent',
    title: 'Prepares renewals for Dario Kessler',
    principal: identityOf(AGENT),
    actsFor: 'emp_dario',
  },
  {
    id: GITHUB_SYNC,
    name: 'GitHub sync',
    kind: 'service',
    title: 'Keeps the GitHub mount fresh',
    principal: Principal.make('service://alienlabs.io/github-sync'),
  },
  {
    id: PAYROLL,
    name: 'Payroll export',
    kind: 'service',
    title: 'Sends pay to the payroll provider each month',
    principal: Principal.make('service://alienlabs.io/payroll-export'),
  },
];

const grantOneByOne: NonNullable<Halo['grants']> = Effect.fnUntraced(function* (
  { actors, resources, findActor, findObject },
  { root, lend, reads, given },
) {
  // Each person reads their own pay, which is a grant on one object.
  const own = new Map<string, Grant.Grant>();
  for (const actor of actors) {
    const object = findObject(PERSON, { source: DIRECTORY_SOURCE, id: actor.id });
    if (object) {
      own.set(
        actor.id,
        yield* root({ kind: 'object', resource: HR, object: object.id, facet: Compensation.id }, [ReadFacet], actor),
      );
    }
  }

  // The services hold what they were given one by one; they are in no group.
  const sync = findActor(GITHUB_SYNC);
  const payroll = findActor(PAYROLL);
  if (sync) {
    for (const entry of resources.filter(({ system }) => system === 'github')) {
      yield* root({ kind: 'resource', resource: entry.id }, reads(entry), sync);
    }
  }
  if (payroll) {
    yield* root({ kind: 'type', resource: STAFF, typename: PERSON }, [ReadObject], payroll);
    yield* root({ kind: 'facet', resource: HR, facet: Compensation.id }, [ReadFacet], payroll);
    yield* root({ kind: 'resource', resource: STAFF }, [SERVICES.directory.calls.read], payroll);
    yield* root({ kind: 'resource', resource: HR }, [SERVICES.directory.calls.read], payroll);
  }

  // The agent holds only what its person lent it, read-only.
  const agent = findActor(AGENT);
  const lender = findActor(agent?.actsFor);
  if (agent && lender) {
    const CRM_READ = [ReadData, SERVICES.crm.calls.read];
    const lent: readonly (readonly [Grant.Grant | undefined, readonly Permission.Definition[]])[] = [
      [given('everyone', STAFF, PERSON), [ReadObject]],
      [given('everyone', STAFF, CALLS), [SERVICES.directory.calls.read]],
      [given('everyone', 'crm:accounts'), CRM_READ],
      [given('everyone', 'crm:users'), CRM_READ],
      [given('deal-desk', 'crm:pipeline:pl_enterprise'), CRM_READ],
      [own.get(lender.id), [ReadFacet]],
    ];
    for (const [parent, definitions] of lent) {
      if (parent) {
        yield* lend(parent, lender, agent, definitions);
      }
    }
  }
});

/** What HALO holds of Alien Labs. */
export const HALO: Halo = {
  actors: ACTORS,
  groups: GROUPS,
  resources: RESOURCES,
  access: ACCESS,
  grants: grantOneByOne,
};
