//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Message, Person, PullRequest, Task } from '@dxos/types';

import * as Gateway from '../Gateway.ts';
import { type Row } from '../mapping.ts';
import { type View, neighboursOf, titleOf, viewOf } from '../view.ts';
import { type Workspace } from '../workspace.ts';
import { makeDxos } from './dxos.ts';
import { EMAIL_SOURCE, NPM_SOURCE } from './mounts.ts';
import { PAGE_LIMITS, pageOf } from './page.ts';
import { peopleOf } from './people.ts';
import { SAMPLE } from './sample.ts';
import { SOURCES, type WorkspaceFiles, tableOf, withService } from './snapshot.ts';
import {
  AuthoredBy,
  Feedback,
  HubAccount,
  HubWaitlist,
  ImplementedBy,
  NpmRelease,
  OpenedBy,
  PackageVersion,
  Release,
  WorkflowRun,
} from './types.ts';

const PERSON = Type.getTypename(Person.Person);

const load = (files: WorkspaceFiles = SAMPLE) => EffectEx.runPromise(makeDxos(files));

const idOf = ({ findObject }: Workspace, typename: string, source: string, id: string): string => {
  const found = findObject(typename, { source, id });
  if (!found) {
    throw new Error(`no ${typename} ${source} ${id}`);
  }
  return found.id;
};

/** An object of a reader's view. */
const readIn = (view: View, id: string) => {
  const index = view.workspace.indexOf(id);
  const object = index === undefined ? undefined : view.objects[index];
  if (!object) {
    throw new Error('the reader has no such object');
  }
  return object;
};

const actorIn = ({ groups, findActor }: Workspace, group: string) => {
  const found = findActor(groups.find(({ id }) => id === group)?.members[0]);
  if (!found) {
    throw new Error(`nobody in ${group}`);
  }
  return found;
};

describe('a person of the workspace', () => {
  test('is one object in the five services, and the hub says what they are called', async ({ expect }) => {
    const model = await load();
    const nia = readIn(viewOf(model), idOf(model.workspace, PERSON, SOURCES.github, 'nia-q'));
    expect(titleOf(nia)).toBe('Nia Quillon');
    expect(nia.keys.map(({ source }) => source).sort()).toEqual(
      [SOURCES.hub, EMAIL_SOURCE, SOURCES.discord, SOURCES.github, SOURCES.linear, NPM_SOURCE, SOURCES.posthog].sort(),
    );
    expect(nia.facets.map(({ facet }) => facet)).toEqual([
      'network.dxos.hub.account',
      'com.github.account',
      'app.linear.user',
      'com.discord.user',
      'com.posthog.person',
    ]);
    // GitHub has another name for her.
    expect(nia.conflicts.map(({ field }) => field)).toContain('fullName');
  });

  test('with no hub account takes the core fields of the next service', async ({ expect }) => {
    const model = await load();
    const id = idOf(model.workspace, PERSON, SOURCES.github, 'bram-o');
    expect(id).toBe(idOf(model.workspace, PERSON, SOURCES.linear, 'lin-bram'));
    const bram = readIn(viewOf(model), id);
    expect(titleOf(bram)).toBe('Bram Osei');
    expect(bram.keys.some(({ source }) => source === SOURCES.hub)).toBe(false);
  });

  test('is joined by a link where no service gives the key', async ({ expect }) => {
    const { workspace } = await load();
    const discord = idOf(workspace, PERSON, SOURCES.discord, '1002');
    expect(discord).toBe(idOf(workspace, PERSON, SOURCES.hub, 'did:halo:SAMPLETOVE'));
    const { workspace: unlinked } = await load({ ...SAMPLE, links: { links: [] } });
    // The link leaves the id of the account as it was.
    expect(idOf(unlinked, PERSON, SOURCES.hub, 'did:halo:SAMPLETOVE')).toBe(discord);
    expect(idOf(unlinked, PERSON, SOURCES.discord, '1002')).not.toBe(discord);
  });

  test('is no bot, and nobody PostHog alone knows', async ({ expect }) => {
    const { workspace } = await load();
    expect(workspace.findObject(PERSON, { source: SOURCES.discord, id: '1003' })).toBeUndefined();
    expect(workspace.findObject(PERSON, { source: SOURCES.posthog, id: 'visitor-1' })).toBeUndefined();
    expect(workspace.objects.filter(({ typename }) => typename === PERSON)).toHaveLength(4);
  });

  test('is counted for each service with those that have a match', async ({ expect }) => {
    const { workspace } = await load();
    const counts = peopleOf(workspace, SAMPLE.snapshot).map(({ service, persons, matched }) => [
      service,
      persons,
      matched,
    ]);
    expect(counts).toEqual([
      ['hub', 2, 2],
      ['github', 2, 2],
      ['linear', 3, 3],
      ['discord', 2, 2],
      ['posthog', 3, 2],
    ]);
  });
});

describe('the hub account', () => {
  test('is withheld with the address from all but the hub admins', async ({ expect }) => {
    const model = await load();
    const nia = idOf(model.workspace, PERSON, SOURCES.github, 'nia-q');
    const admin = readIn(viewOf(model, actorIn(model.workspace, 'hub-admins')), nia);
    expect(admin.withheld).toEqual([]);
    expect(admin.keys.some(({ source }) => source === EMAIL_SOURCE)).toBe(true);

    const bram = model.workspace.actors.find(({ name }) => name === 'Bram Osei');
    const reader = readIn(viewOf(model, bram), nia);
    expect(titleOf(reader)).toBe('Nia Quillon');
    expect(reader.withheld).toEqual([HubAccount.id]);
    expect(reader.keys.some(({ source }) => source === EMAIL_SOURCE)).toBe(false);
    expect(JSON.stringify(reader)).not.toContain('nia@example.com');
  });

  test('is withheld from the community, who read what is public and no more', async ({ expect }) => {
    const model = await load();
    const view = viewOf(model, actorIn(model.workspace, 'community'));
    const tove = readIn(view, idOf(model.workspace, PERSON, SOURCES.discord, '1002'));
    expect(tove.withheld).toEqual([HubAccount.id, HubWaitlist.id]);
    expect(tove.keys.map(({ source }) => source)).toEqual([SOURCES.hub, SOURCES.discord]);
    // The name in use is the hub's, and it is there for who may not read the account.
    expect(titleOf(readIn(view, idOf(model.workspace, PERSON, SOURCES.discord, '1001')))).toBe('Nia Quillon');
    const types = new Set(view.objects.flatMap((object) => object?.typename ?? []));
    expect(types).not.toContain('network.dxos.type.waitlistEntry');
    expect(types).not.toContain('network.dxos.type.insight');
    expect(view.objects.flatMap((object) => (object ? titleOf(object) : []))).not.toContain('cellar');
    expect(JSON.stringify(view.objects)).not.toContain('@example.com');
  });
});

describe('the waitlist of the hub', () => {
  const withWaitlist = (...waitlist: Row[]): WorkspaceFiles => {
    const { snapshot } = SAMPLE;
    const mounts = { ...snapshot.mounts, [SOURCES.hub]: { ...snapshot.mounts[SOURCES.hub], waitlist } };
    return { ...SAMPLE, snapshot: { ...snapshot, mounts } };
  };

  test('is a facet of whoever has the address, which the hub admins alone read', async ({ expect }) => {
    const before = await load();
    const model = await load(withWaitlist({ id: '1', email: 'bram@example.com', status: 'pending', createdAt: null }));
    const id = idOf(model.workspace, PERSON, SOURCES.github, 'bram-o');
    // The id is not made from the address, though the row of the hub comes first.
    expect(id).toBe(idOf(before.workspace, PERSON, SOURCES.github, 'bram-o'));
    const facetsFor = (group: string) =>
      readIn(viewOf(model, actorIn(model.workspace, group)), id).facets.map(({ facet }) => facet);
    expect(facetsFor('hub-admins')).toContain(HubWaitlist.id);
    const bram = model.workspace.actors.find(({ name }) => name === 'Bram Osei');
    const own = readIn(viewOf(model, bram), id);
    expect(own.withheld).toContain(HubWaitlist.id);
    expect(own.facets.map(({ facet }) => facet)).not.toContain(HubWaitlist.id);
  });

  test('makes no person of an address that nothing else has', async ({ expect }) => {
    const { workspace } = await load(withWaitlist({ id: '1', email: 'nobody@example.com', status: 'pending' }));
    expect(workspace.objects.filter(({ typename }) => typename === PERSON)).toHaveLength(4);
  });
});

describe('an invitation code', () => {
  test('that notes the name of a Discord user joins them to whoever redeemed it', async ({ expect }) => {
    const { snapshot } = SAMPLE;
    const code = snapshot.mounts[SOURCES.hub].code.map((row) => ({
      ...row,
      redeemedByIdentityDid: 'did:halo:SAMPLETOVE',
      discordUserId: null,
      discordUsername: 'tove.k',
    }));
    const mounts = { ...snapshot.mounts, [SOURCES.hub]: { ...snapshot.mounts[SOURCES.hub], code } };
    const { workspace } = await load({ ...SAMPLE, links: { links: [] }, snapshot: { ...snapshot, mounts } });
    expect(idOf(workspace, PERSON, SOURCES.discord, '1002')).toBe(
      idOf(workspace, PERSON, SOURCES.hub, 'did:halo:SAMPLETOVE'),
    );
  });
});

describe('the feedback of a user', () => {
  const FEEDBACK = Type.getTypename(Feedback);

  test('leads to the person that sent it, by any id they used the application under', async ({ expect }) => {
    const { workspace, ...model } = await load();
    const view = viewOf({ workspace, ...model });
    const senderOf = (id: string) =>
      neighboursOf(view, idOf(workspace, FEEDBACK, SOURCES.posthog, id)).find(({ via }) => via === 'sender')?.id;
    expect(senderOf('response-1')).toBe(idOf(workspace, PERSON, SOURCES.discord, '1001'));
    expect(senderOf('ticket-1')).toBe(idOf(workspace, PERSON, SOURCES.linear, 'lin-ilse'));
    expect(senderOf('ticket-2')).toBeUndefined();
  });

  test('is one object where an issue was made of a response', async ({ expect }) => {
    const { workspace } = await load();
    expect(workspace.objects.filter(({ typename }) => typename === FEEDBACK)).toHaveLength(3);
    expect(idOf(workspace, FEEDBACK, SOURCES.linear, 'lin-issue')).toBe(
      idOf(workspace, FEEDBACK, SOURCES.posthog, 'response-1'),
    );
  });

  test('is not for the community to read', async ({ expect }) => {
    const model = await load();
    const view = viewOf(model, actorIn(model.workspace, 'community'));
    expect(view.objects.some((object) => object?.typename === FEEDBACK)).toBe(false);
  });
});

describe('a release', () => {
  test('is what its package versions refer to, and a version of no release refers to none', async ({ expect }) => {
    const model = await load();
    const { workspace } = model;
    const view = viewOf(model);
    const release = idOf(workspace, Type.getTypename(Release), SOURCES.github, 'examplecorp/orchard@v1.2.0');
    const versionOf = (version: string) =>
      idOf(workspace, Type.getTypename(PackageVersion), NPM_SOURCE, `@examplecorp/apple/${version}`);
    const refersTo = (id: string) =>
      neighboursOf(view, id).flatMap((entry) => (entry.direction === 'out' ? entry.via : []));
    expect(refersTo(versionOf('1.2.0'))).toEqual(['package', 'release']);
    expect(refersTo(versionOf('1.3.0-main.1'))).toEqual(['package']);
    expect(neighboursOf(view, release).find(({ via }) => via === 'release')?.id).toBe(versionOf('1.2.0'));
    const [facet] = readIn(view, release).facets;
    expect(facet.facet).toBe(NpmRelease.id);
    expect(facet.fields.map(({ path, value }) => [path, value])).toEqual([
      ['version', '1.2.0'],
      ['packages', 1],
      ['distTags', 'latest'],
    ]);
  });
});

describe('work', () => {
  test('of every service leads from the person that did it', async ({ expect }) => {
    const { workspace, ...model } = await load();
    const reached = (source: string, id: string) =>
      neighboursOf(viewOf({ workspace, ...model }), idOf(workspace, PERSON, source, id))
        .filter(({ direction }) => direction === 'in')
        .map(({ via, id }) => `${via} ${id}`);
    const message = (id: string) => idOf(workspace, Type.getTypename(Message.Message), SOURCES.discord, id);
    const task = (source: string, id: string) => idOf(workspace, Type.getTypename(Task.Task), source, id);
    const pull = idOf(workspace, Type.getTypename(PullRequest.PullRequest), SOURCES.github, 'examplecorp/orchard/7');
    // The hub knows her by the link alone, and her message by her account on Discord.
    expect(reached(SOURCES.hub, 'did:halo:SAMPLETOVE')).toContain(`sender.contact ${message('4001')}`);
    const nia = reached(SOURCES.github, 'nia-q');
    expect(nia).toContain(`sender.contact ${message('4002')}`);
    expect(nia).toContain(`${Type.getTypename(OpenedBy)} ${task(SOURCES.linear, 'lin-issue')}`);
    const bram = reached(SOURCES.linear, 'lin-bram');
    expect(bram).toContain(`${Type.getTypename(AuthoredBy)} ${pull}`);
    expect(bram).toContain(`assignee.contact ${task(SOURCES.github, 'examplecorp/orchard/5')}`);
  });

  test('a run leads to its pull request by the commit, and to the person that started it', async ({ expect }) => {
    const model = await load();
    const run = idOf(model.workspace, Type.getTypename(WorkflowRun), SOURCES.github, '901');
    expect(neighboursOf(viewOf(model), run).map(({ via, title }) => [via, title])).toEqual([
      ['workflow', 'Check'],
      ['pullRequest', 'Prune the old branches'],
      ['startedBy', 'Bram Osei'],
    ]);
  });

  test('an issue leads to the pull request attached to it, and is not the issue of another service', async ({
    expect,
  }) => {
    const model = await load();
    const { workspace } = model;
    const issue = idOf(workspace, Type.getTypename(Task.Task), SOURCES.linear, 'lin-issue');
    const pull = idOf(workspace, Type.getTypename(PullRequest.PullRequest), SOURCES.github, 'examplecorp/orchard/7');
    expect(neighboursOf(viewOf(model), issue).find(({ via }) => via === Type.getTypename(ImplementedBy))?.id).toBe(
      pull,
    );
    expect(workspace.objects.filter(({ typename }) => typename === Type.getTypename(Task.Task))).toHaveLength(2);
  });

  test('a call is checked, and reaches nobody without the grant', async ({ expect }) => {
    const model = await load();
    const merge = Gateway.findOperation(model.workspace, 'github', 'mergePullRequest');
    const suspend = Gateway.findOperation(model.workspace, 'hub', 'suspendAccount');
    const core = model.workspace.actors.find(({ name }) => name === 'Bram Osei');
    if (!merge || !suspend || !core) {
      throw new Error('no such operation or actor');
    }
    const REPOS = 'github:repos:public';
    expect(Gateway.explain(model, core, merge, REPOS).permitted).toBe(true);
    expect(Gateway.explain(model, actorIn(model.workspace, 'community'), merge, REPOS).permitted).toBe(false);
    expect(Gateway.explain(model, core, suspend, 'hub:accounts').permitted).toBe(false);
    expect(Gateway.explain(model, actorIn(model.workspace, 'hub-admins'), suspend, 'hub:accounts').permitted).toBe(
      true,
    );
  });

  test('every resource a row is governed by is one that is given', async ({ expect }) => {
    const { workspace } = await load();
    const governed = new Set(
      workspace.objects.flatMap(({ parts }) =>
        parts.flatMap(({ resource, facets }) => [resource, ...facets.map((facet) => facet.resource)]),
      ),
    );
    expect([...governed].filter((id) => id !== undefined && !workspace.findResource(id))).toEqual([]);
  });
});

describe('a snapshot', () => {
  test('notes the limit of a table and how many rows the service has', ({ expect }) => {
    const { mounts, windows } = SAMPLE.snapshot;
    expect(mounts[SOURCES.github].versions).toHaveLength(2);
    expect(windows[SOURCES.github].versions).toEqual({ limit: 2, total: 40, of: 'the last 2 of each package' });
    // Discord does not say how many there are.
    expect(windows[SOURCES.discord].messages.total).toBeUndefined();
  });

  test('keeps the other services when one is taken again', ({ expect }) => {
    const failed = { ...SAMPLE.snapshot, failed: { [SOURCES.hub]: '503' } };
    const next = withService(failed, SOURCES.hub, { plan: tableOf([{ name: 'pro' }], { limit: 1, total: 1 }) });
    expect(next.failed).toEqual({});
    expect(next.mounts[SOURCES.hub]).toEqual({ plan: [{ name: 'pro' }] });
    expect(next.mounts[SOURCES.linear]).toBe(SAMPLE.snapshot.mounts[SOURCES.linear]);
  });

  test('is cut for a page with the messages of the core team first, then of those with a match', ({ expect }) => {
    const { limit } = PAGE_LIMITS[SOURCES.discord].messages;
    const { snapshot } = SAMPLE;
    const [sample] = snapshot.mounts[SOURCES.discord].messages;
    // The newest are all of a stranger, and the next of one with an account.
    const by = (authorId: string, count: number, day: number) =>
      Array.from({ length: count }, (_, index) => ({
        ...sample,
        id: `${authorId}-${index}`,
        authorId,
        createdAt: `2026-12-${day}T00:00:00.000Z`,
      }));
    const messages = [...by('9999', limit, 29), ...by('1002', limit, 28), ...by('1001', 20, 10)];
    const tables = { ...snapshot.mounts[SOURCES.discord], messages };
    const page = pageOf({
      ...SAMPLE,
      snapshot: { ...snapshot, mounts: { ...snapshot.mounts, [SOURCES.discord]: tables } },
    });
    const authors = page.mounts[SOURCES.discord].messages.map(({ authorId }) => authorId);
    expect(authors).toHaveLength(limit);
    expect(authors.slice(0, 20)).toEqual(Array.from({ length: 20 }, () => '1001'));
    expect(new Set(authors.slice(20))).toEqual(new Set(['1002']));
  });

  test('is cut for a page with the linked accounts first, and makes no object of a cut row', async ({ expect }) => {
    const limit = PAGE_LIMITS[SOURCES.hub].account.limit;
    const strangers = Array.from({ length: limit + 5 }, (_, index) => ({
      identityDid: `did:halo:SAMPLE${index}`,
      email: `stranger${index}@example.com`,
    }));
    const { snapshot } = SAMPLE;
    const accounts = [...strangers, ...snapshot.mounts[SOURCES.hub].account];
    const { attachments } = snapshot.mounts[SOURCES.linear];
    const crowded = withService(snapshot, SOURCES.hub, { account: tableOf(accounts, { limit: 1000 }) });
    // An attachment of an issue that is not there.
    const full = withService(crowded, SOURCES.linear, { attachments: tableOf(attachments, { limit: 10 }) });
    const page = pageOf({ ...SAMPLE, snapshot: full });
    const kept = page.mounts[SOURCES.hub].account.map(({ identityDid }) => identityDid);
    expect(kept).toHaveLength(limit);
    expect(kept.slice(0, 2)).toEqual(['did:halo:SAMPLENIA', 'did:halo:SAMPLETOVE']);
    const { workspace } = await load({ ...SAMPLE, snapshot: page });
    expect(workspace.findObject(Type.getTypename(Task.Task), { source: SOURCES.linear, id: 'lin-issue' })).toBe(
      undefined,
    );
  });
});
