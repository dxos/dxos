//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Type } from '@dxos/echo';
import { Person, PullRequest } from '@dxos/types';

import { ALIEN_LABS, loadAccess } from './alienlabs/company.ts';
import { DIRECTORY_SOURCE, GITHUB_SOURCE } from './alienlabs/mounts.ts';
import { AuthoredBy, Compensation, PersonRemarks } from './alienlabs/types.ts';
import { facetWritable, fieldWritable, neighboursOf, readersOf, titleIn, titleOf, viewOf } from './view.ts';
import { type Actor } from './workspace.ts';

const { objects: COMPANY, findActor, findObject } = ALIEN_LABS;

const PERSON = Type.getTypename(Person.Person);
const PULL_REQUEST = Type.getTypename(PullRequest.PullRequest);

const actor = (id: string): Actor => {
  const found = findActor(id);
  if (!found) {
    throw new Error(`no actor ${id}`);
  }
  return found;
};

const person = (id: string) => {
  const found = findObject(PERSON, { source: DIRECTORY_SOURCE, id });
  if (!found) {
    throw new Error(`no person ${id}`);
  }
  return found;
};

describe('neighboursOf', () => {
  test('gives what an object refers to and what refers to it, each with the ref it is by', async ({ expect }) => {
    const model = await loadAccess();
    const view = viewOf(model);
    const omar = neighboursOf(view, person('emp_omar').id);
    expect(omar.length).toBeGreaterThan(0);
    // A person refers to nothing; pull requests are theirs by the relation, and tasks by the assignee ref.
    const authored = omar.filter(({ via }) => via === Type.getTypename(AuthoredBy));
    expect(authored.length).toBeGreaterThan(0);
    expect(
      authored.every((entry) => entry.direction === 'in' && entry.relation && entry.typename === PULL_REQUEST),
    ).toBe(true);
    expect(omar.some(({ direction, via }) => direction === 'in' && via === 'assignee.contact')).toBe(true);

    const [pull] = authored;
    const back = neighboursOf(view, pull.id).find(({ id }) => id === person('emp_omar').id);
    expect(back).toMatchObject({ direction: 'out', relation: true, title: 'Omar Haddad' });
  });

  test('holds no object the reader may not read', async ({ expect }) => {
    const model = await loadAccess();
    const id = person('emp_omar').id;
    const all = neighboursOf(viewOf(model), id);
    const lent = neighboursOf(viewOf(model, actor('agent_dario')), id);
    // The agent was lent the directory and the CRM, and nothing of GitHub.
    expect(lent.length).toBeLessThan(all.length);
    expect(lent.some(({ typename }) => typename === PULL_REQUEST)).toBe(false);
  });
});

describe('readersOf', () => {
  test('tells who reads all of a type from who reads some', async ({ expect }) => {
    const model = await loadAccess();
    const people = readersOf(model)[PERSON];
    const total = COMPANY.filter(({ typename }) => typename === PERSON).length;
    const of = (id: string) => people.find((reader) => reader.actor.id === id);
    expect(of('emp_omar')).toMatchObject({ visible: total, total });
    // The contractor only GitHub knows is not there for one with no GitHub account.
    expect(of('emp_petra')).toMatchObject({ visible: total - 1, total });
    expect(of('service_github_sync')?.visible).toBeLessThan(total);
  });
});

describe('writing', () => {
  const column = { kind: 'orm', mount: 'directory', source: DIRECTORY_SOURCE, table: 'people' } as const;

  test('a column the mount only reads is not writable, whoever asks', async ({ expect }) => {
    const model = await loadAccess();
    const felix = person('emp_felix');
    const origin = { ...column, column: 'fullName', writable: false };
    expect(fieldWritable(model, actor('emp_petra'), felix, 'fullName', origin).kind).toBe('read-only-source');
  });

  test('a writable column is written by those with the grant and by no one else', async ({ expect }) => {
    const model = await loadAccess();
    const felix = person('emp_felix');
    const origin = { ...column, column: 'band', facet: Compensation.id, writable: true };
    expect(facetWritable(model, actor('emp_petra'), felix, Compensation.id, origin).kind).toBe('writable');
    expect(facetWritable(model, actor('emp_felix'), felix, Compensation.id, origin).kind).toBe('denied');
  });

  test('what is written in the graph is written by those who may write the graph', async ({ expect }) => {
    const model = await loadAccess();
    const omar = person('emp_omar');
    expect(facetWritable(model, actor('emp_omar'), omar, PersonRemarks.id, { kind: 'first-party' }).kind).toBe(
      'writable',
    );
    expect(facetWritable(model, actor('agent_dario'), omar, PersonRemarks.id, { kind: 'first-party' }).kind).toBe(
      'denied',
    );
  });
});

describe('titleOf', () => {
  test('names an object by the first field that names things', ({ expect }) => {
    const origin = { kind: 'first-party' } as const;
    expect(titleOf({ fields: [{ path: 'title', value: 'A task', origin }], facets: [], keys: [] })).toBe('A task');
    expect(titleOf({ fields: [], facets: [], keys: [{ source: 'github.com', id: 'r1', origin }] })).toBe('r1');
  });

  test('names an object that has no field by what a facet calls it', async ({ expect }) => {
    const contractor = findObject(PERSON, { source: GITHUB_SOURCE, id: 'idrisb' });
    expect(titleIn(viewOf(await loadAccess()), contractor?.id ?? '')).toBe('Idris Bekele');
  });
});
