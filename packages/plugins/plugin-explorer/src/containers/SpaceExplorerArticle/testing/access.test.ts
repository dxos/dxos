//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Type } from '@dxos/echo';
import { Check, Principal } from '@dxos/permission';
import { Person, PullRequest } from '@dxos/types';

import {
  type AccessModel,
  ReadFacet,
  explain,
  facetTarget,
  groupsOf,
  holdersOf,
  holdingOf,
  holdingsOf,
  membersOf,
  permits,
  readAccess,
} from './access.ts';
import { ALIEN_LABS, loadAccess } from './alienlabs/company.ts';
import { DIRECTORY_SOURCE, GITHUB_SOURCE } from './alienlabs/mounts.ts';
import { Compensation, GithubAccount, PersonRemarks } from './alienlabs/types.ts';
import * as Gateway from './Gateway.ts';
import { link, project } from './mapping.ts';
import { type Actor, type WorkspaceObject } from './workspace.ts';

const { objects: COMPANY, groups, resources, services, findObject, findActor, findGroup, findResource } = ALIEN_LABS;

const PERSON = Type.getTypename(Person.Person);

const actor = (id: string): Actor => {
  const found = findActor(id);
  if (!found) {
    throw new Error(`no actor ${id}`);
  }
  return found;
};

const personOf = (id: string): WorkspaceObject => {
  const found = findObject(PERSON, { source: DIRECTORY_SOURCE, id });
  if (!found) {
    throw new Error(`no person ${id}`);
  }
  return found;
};

const facetOf = (object: WorkspaceObject, facet: string) => {
  const found = object.parts.flatMap(({ facets }) => facets).find((entry) => entry.facet === facet);
  if (!found) {
    throw new Error(`no facet ${facet}`);
  }
  return found;
};

const view = (model: AccessModel, reader: Actor) =>
  link(COMPANY.map((object) => project(object, readAccess(model, reader, object))));

describe('the company', () => {
  test('a person is one object with a key for each system that knows them', ({ expect }) => {
    const people = COMPANY.filter(({ typename }) => typename === PERSON);
    // Fourteen of the directory, and a contractor GitHub alone knows.
    expect(people).toHaveLength(15);
    const omar = project(personOf('emp_omar'));
    expect(omar?.keys.map(({ source }) => source)).toEqual([
      'directory.alienlabs.io',
      'github.com',
      'slack.com',
      'linear.app',
      'crm.alienlabs.io',
    ]);
    expect(omar?.facets.map(({ facet }) => facet.split('.').at(-1))).toEqual([
      'compensation',
      'githubAccount',
      'linearUser',
      'slackProfile',
      'crmUser',
      'remarks',
    ]);
  });

  test('a pull request leads to the one person its author login is a key of', ({ expect }) => {
    const linked = link(COMPANY.map((object) => project(object)));
    const pulls = linked.filter((object) => object?.typename === Type.getTypename(PullRequest.PullRequest));
    expect(pulls.length).toBeGreaterThan(0);
    for (const pull of pulls) {
      expect(pull?.relations).toHaveLength(1);
      const author = linked[pull?.relations[0].target ?? -1];
      expect(author?.typename).toBe(PERSON);
      const login = pull?.fields.find(({ path }) => path === 'author')?.value;
      expect(author?.keys).toContainEqual(expect.objectContaining({ source: GITHUB_SOURCE, id: login }));
    }
  });
});

describe('reading data', () => {
  test('an engineer reads a colleague, and not what the colleague is paid', async ({ expect }) => {
    const model = await loadAccess();
    const omar = actor('emp_omar');
    const felix = personOf('emp_felix');
    const seen = project(felix, readAccess(model, omar, felix));
    expect(seen?.fields.find(({ path }) => path === 'fullName')?.value).toBe('Felix Andersen');
    expect(seen?.facets.map(({ facet }) => facet)).not.toContain(Compensation.id);
    expect(seen?.withheld).toEqual([Compensation.id]);

    const denied = explain(model, omar, 'read', facetTarget(felix, facetOf(felix, Compensation.id)));
    expect(denied).toMatchObject({ _tag: 'Denied', reason: { kind: 'no-grant' } });
  });

  test('People Operations reads and writes it, as a member of the group that holds it', async ({ expect }) => {
    const model = await loadAccess();
    const petra = actor('emp_petra');
    const felix = personOf('emp_felix');
    const target = facetTarget(felix, facetOf(felix, Compensation.id));
    const allowed = explain(model, petra, 'read', target);
    expect(Check.isAllowed(allowed)).toBe(true);
    if (Check.isAllowed(allowed)) {
      // The grant is made out to her team.
      expect(allowed.chain).toHaveLength(1);
      expect(allowed.chain[0].audience).toBe(findGroup('people-operations')?.principal);
      expect(holdingOf(model, petra, allowed.chain[0])?.held).toEqual({
        kind: 'group',
        path: ['people-operations'],
      });
    }
    expect(permits(model, petra, 'write', target)).toBe(true);
  });

  test('everyone reads their own pay, by a grant on that one object', async ({ expect }) => {
    const model = await loadAccess();
    const omar = actor('emp_omar');
    const own = personOf('emp_omar');
    const allowed = explain(model, omar, 'read', facetTarget(own, facetOf(own, Compensation.id)));
    expect(Check.isAllowed(allowed)).toBe(true);
    if (Check.isAllowed(allowed)) {
      expect(model.info.get(allowed.chain[0].id)).toMatchObject({
        scope: { kind: 'object', object: own.id, facet: Compensation.id },
        definitions: [ReadFacet],
        held: { kind: 'direct' },
      });
    }
    expect(permits(model, omar, 'write', facetTarget(own, facetOf(own, Compensation.id)))).toBe(false);
  });

  test('a facet of a system the reader has no account in is withheld', async ({ expect }) => {
    const model = await loadAccess();
    const petra = actor('emp_petra');
    const omar = personOf('emp_omar');
    const seen = project(omar, readAccess(model, petra, omar));
    expect(seen?.withheld).toContain(GithubAccount.id);
    // What was written in the graph is read by everyone in the directory.
    expect(seen?.facets.map(({ facet }) => facet)).toContain(PersonRemarks.id);
  });

  test('a person only GitHub knows is there for those with a GitHub account alone', async ({ expect }) => {
    const model = await loadAccess();
    const contractor = findObject(PERSON, { source: GITHUB_SOURCE, id: 'idrisb' });
    expect(contractor).toBeDefined();
    if (contractor) {
      const seen = project(contractor, readAccess(model, actor('emp_omar'), contractor));
      expect(seen?.facets.map(({ facet }) => facet)).toEqual([GithubAccount.id]);
      expect(seen?.fields).toEqual([]);
      expect(project(contractor, readAccess(model, actor('emp_petra'), contractor))).toBeUndefined();
    }
  });

  test('every reader gets fewer objects than there are, and a service that is a member of nothing gets its own', async ({
    expect,
  }) => {
    const model = await loadAccess();
    const count = (id: string) => view(model, actor(id)).filter(Boolean).length;
    expect(count('emp_omar')).toBeLessThan(COMPANY.length);
    expect(count('emp_omar')).toBeGreaterThan(count('service_payroll'));
    expect(groupsOf(ALIEN_LABS, actor('service_payroll'))).toEqual([]);
    const types = new Set(view(model, actor('service_payroll')).flatMap((object) => object?.typename ?? []));
    expect([...types]).toEqual([PERSON]);
  });
});

describe('groups', () => {
  const find = (id: string) => {
    const found = findGroup(id);
    if (!found) {
      throw new Error(`no group ${id}`);
    }
    return found;
  };
  const ENTERPRISE = { resource: 'github:repo:9005' };

  test('a group is a principal of its own, and neither an actor nor a space', ({ expect }) => {
    expect(new Set(groups.map(({ principal }) => Principal.kind(principal)))).toEqual(new Set(['other']));
    expect(new Set(groups.map(({ principal }) => principal)).size).toBe(groups.length);
    expect(groups.flatMap(({ members }) => members).filter((id) => !findGroup(id) && !findActor(id))).toEqual([]);
  });

  test('no resource is a group, and each is in one service', ({ expect }) => {
    expect(resources.filter(({ id }) => findGroup(id))).toEqual([]);
    expect(groups.filter((group) => 'system' in group)).toEqual([]);
    // Every resource a row is governed by is one that access is given to.
    const governed = new Set(COMPANY.flatMap(({ parts }) => parts.flatMap(({ resource }) => resource ?? [])));
    expect([...governed].filter((id) => !findResource(id))).toEqual([]);
  });

  test('one group holds grants in several services', async ({ expect }) => {
    const model = await loadAccess();
    const given = holdingsOf(model, find('engineering')).filter(({ held }) => held.kind === 'direct');
    const systems = new Set(given.map(({ scope }) => findResource(scope.resource)?.system));
    expect([...systems].sort()).toEqual(['github', 'linear', 'slack']);
  });

  test('a repository given to a group is given to each who is in it', async ({ expect }) => {
    const model = await loadAccess();
    const omar = actor('emp_omar');
    const allowed = explain(model, omar, 'write', ENTERPRISE);
    expect(Check.isAllowed(allowed)).toBe(true);
    if (Check.isAllowed(allowed)) {
      expect(holdingOf(model, omar, allowed.chain[0])?.held).toEqual({ kind: 'group', path: ['engineering'] });
    }
    expect(permits(model, actor('emp_ben'), 'read', ENTERPRISE)).toBe(false);
    expect(holdersOf(model, ENTERPRISE.resource).map(({ id }) => id)).toEqual(
      expect.arrayContaining(['leadership', 'engineering', 'emp_lucia']),
    );
  });

  test('a grant to a group reaches who is in a group in it, and each group says so', async ({ expect }) => {
    const model = await loadAccess();
    const general = 'slack:channel:C0GENERAL';
    const [held] = holdingsOf(model, actor('emp_omar')).filter(({ scope }) => scope.resource === general);
    expect(held.held).toEqual({ kind: 'group', path: ['engineering', 'everyone'] });
    expect(membersOf(ALIEN_LABS, find('everyone'))).toHaveLength(14);

    // Mireille is on the deal desk because Leadership is.
    const enterprise = { resource: 'crm:pipeline:pl_enterprise' };
    const allowed = explain(model, actor('emp_mireille'), 'write', enterprise);
    expect(Check.isAllowed(allowed)).toBe(true);
    if (Check.isAllowed(allowed)) {
      expect(holdingOf(model, actor('emp_mireille'), allowed.chain[0])?.held).toEqual({
        kind: 'group',
        path: ['leadership', 'deal-desk'],
      });
    }
    expect(permits(model, actor('emp_omar'), 'read', enterprise)).toBe(false);
  });
});

describe('an agent', () => {
  test('holds only what its person lent it, each grant with its person as the signer of the chain', async ({
    expect,
  }) => {
    const model = await loadAccess();
    const agent = actor('agent_dario');
    const holdings = holdingsOf(model, agent);
    expect(holdings.length).toBeGreaterThan(0);
    expect(holdings.every(({ held }) => held.kind === 'delegation' && held.by === 'emp_dario')).toBe(true);
    expect(holdings.every(({ grant }) => grant.expiresAt !== undefined && (grant.proofs?.length ?? 0) === 1)).toBe(
      true,
    );
  });

  test('may call a read operation its person can, and is denied the write one', async ({ expect }) => {
    const model = await loadAccess();
    const agent = actor('agent_dario');
    const read = Gateway.findOperation(ALIEN_LABS, 'crm', 'readDeal');
    const write = Gateway.findOperation(ALIEN_LABS, 'crm', 'updateDealStage');
    expect(read && write).toBeDefined();
    if (!read || !write) {
      return;
    }
    const enterprise = 'crm:pipeline:pl_enterprise';
    const passed = Gateway.explain(model, agent, read, enterprise);
    expect(passed.permitted).toBe(true);
    expect(Check.isAllowed(passed.data)).toBe(true);
    const [{ result }] = passed.requirements;
    if (Check.isAllowed(result)) {
      // The agent's grant, then the grant to the deal desk that Dario holds as a member.
      expect(result.chain).toHaveLength(2);
      expect(result.chain[0].signer?.did).toBe(actor('emp_dario').principal);
    }
    const denied = Gateway.explain(model, agent, write, enterprise);
    expect(denied.permitted).toBe(false);
    expect(denied.requirements[0].requirement.command).toBe(services.crm.calls.write.command);
    expect(denied.requirements[0].result).toMatchObject({ _tag: 'Denied', reason: { kind: 'no-grant' } });
    // Dario himself may.
    expect(Gateway.explain(model, actor('emp_dario'), write, enterprise).permitted).toBe(true);
  });
});

describe('the gateway', () => {
  test("a call the caller may make is refused where the data it returns is not the caller's to read", async ({
    expect,
  }) => {
    const model = await loadAccess();
    const agent = actor('agent_dario');
    const [person, team] = [
      Gateway.findOperation(ALIEN_LABS, 'directory', 'readPerson'),
      Gateway.findOperation(ALIEN_LABS, 'directory', 'readTeam'),
    ];
    expect(person && team).toBeDefined();
    if (person && team) {
      // The agent was lent the directory's read calls and the people, and not the teams.
      expect(Gateway.explain(model, agent, person, 'directory:staff').permitted).toBe(true);
      const refused = Gateway.explain(model, agent, team, 'directory:staff');
      expect(refused.requirements.every(({ result }) => Check.isAllowed(result))).toBe(true);
      expect(refused.data).toMatchObject({ _tag: 'Denied', reason: { kind: 'policy' } });
      expect(refused.permitted).toBe(false);
      expect(Gateway.invoke(model, agent, team, 'directory:staff')._tag).toBe('Denied');
    }
  });

  test('a mount stands as the credential it is called with does', ({ expect }) => {
    expect(Gateway.status(ALIEN_LABS, { credential: 'github-app' })).toBe('connected');
    expect(Gateway.status(ALIEN_LABS, { credential: 'slack-bot' })).toBe('expiring');
    expect(Gateway.status(ALIEN_LABS, { credential: 'crm-oauth' })).toBe('disconnected');
  });

  test('a permitted call to a service whose credential has expired is not made', async ({ expect }) => {
    const model = await loadAccess();
    const read = Gateway.findOperation(ALIEN_LABS, 'crm', 'readDeal');
    if (read) {
      expect(Gateway.invoke(model, actor('emp_dario'), read, 'crm:pipeline:pl_enterprise')).toEqual({
        _tag: 'Unavailable',
        status: 'disconnected',
      });
    }
  });

  test('no outcome and no credential has a field for a secret', async ({ expect }) => {
    const model = await loadAccess();
    const list = Gateway.findOperation(ALIEN_LABS, 'github', 'listPullRequests');
    const [repo] = list ? Gateway.resourcesOf(model, list) : [];
    const outcome = list && repo ? Gateway.invoke(model, actor('emp_omar'), list, repo.id) : undefined;
    expect(outcome).toMatchObject({ _tag: 'Called', operation: 'listPullRequests' });
    expect(Object.keys(outcome ?? {}).sort()).toEqual(['_tag', 'objects', 'operation', 'resource', 'service']);
    for (const credential of ALIEN_LABS.credentials) {
      expect(Object.keys(credential)).not.toEqual(expect.arrayContaining(['value', 'secret', 'token', 'key']));
    }
  });
});
