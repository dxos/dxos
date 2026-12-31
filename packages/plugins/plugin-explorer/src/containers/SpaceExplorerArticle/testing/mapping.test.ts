//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  type Access,
  type FacetMapping,
  type Mount,
  type MountSource,
  type TypeMapping,
  assemble,
  conflictValue,
  firstKey,
  link,
  mapFacetRow,
  mapTypeRow,
  matchKeys,
  project,
  toProps,
} from './mapping.ts';

const PERSON = 'example.type.person';
const PAY = 'example.facet.pay';
const ACCOUNT = 'example.facet.account';

const people: TypeMapping = {
  typename: PERSON,
  table: 'people',
  keys: [
    { source: 'hr.example', columns: ['id'] },
    { source: 'code.example', columns: ['login'] },
  ],
  resource: 'hr:staff',
  facetResources: { [PAY]: 'hr:pay' },
  writable: false,
  fields: [
    { kind: 'column', field: 'fullName', column: 'name' },
    { kind: 'const', field: 'emails.0.label', value: 'work' },
    { kind: 'column', field: 'emails.0.value', column: 'email' },
    { kind: 'column', field: 'salary', column: 'salary', facet: PAY, writable: true },
    { kind: 'column', field: 'currency', column: 'currency', facet: PAY },
  ],
};

const users: FacetMapping = {
  facet: ACCOUNT,
  of: PERSON,
  table: 'users',
  keys: [{ source: 'code.example', columns: ['login'] }],
  resource: 'code:users',
  writable: false,
  fields: [{ kind: 'column', field: 'login', column: 'login' }],
};

const hr: Mount = {
  name: 'hr',
  label: 'HR',
  tag: 1,
  source: 'hr.example',
  icon: '',
  credential: 'hr',
  types: [people],
};
const code: Mount = {
  name: 'code',
  label: 'Code',
  tag: 2,
  source: 'code.example',
  icon: '',
  credential: 'code',
  types: [
    {
      typename: 'example.type.change',
      table: 'changes',
      keys: [{ source: 'code.example', columns: ['repo', 'number'] }],
      resource: 'code:repo:{repo}',
      writable: false,
      fields: [
        { kind: 'column', field: 'title', column: 'title' },
        { kind: 'ref', field: 'author', columns: ['author'], target: PERSON, source: 'code.example' },
        {
          kind: 'ref',
          field: 'reviewer',
          columns: ['reviewer'],
          target: PERSON,
          source: 'code.example',
          optional: true,
        },
      ],
    },
  ],
  facets: [users],
};

const ada = { id: 'p1', name: 'Ada Quill', email: 'ada@example.org', login: 'adaq', salary: 100, currency: 'EUR' };

const sources: MountSource[] = [
  { mount: hr, tables: { people: [ada, { ...ada, id: 'p2', name: 'Bo Reed', email: 'bo@example.org', login: null }] } },
  {
    mount: code,
    tables: {
      users: [
        { login: 'adaq', name: 'ada-on-code' },
        { login: 'ghost', name: 'Ghost Writer' },
      ],
      changes: [
        { repo: 'r1', number: 1, title: 'By Ada', author: 'adaq', reviewer: 'nobody' },
        { repo: 'r1', number: 2, title: 'By nobody', author: 'nobody', reviewer: null },
      ],
    },
  },
];

const fieldsOf = (fields: readonly { path: string; value: unknown }[]) =>
  Object.fromEntries(fields.map(({ path, value }) => [path, value]));

describe('matchKeys', () => {
  test('joins entries whose key sets intersect, through a chain of them', ({ expect }) => {
    const groups = matchKeys([
      { typename: PERSON, keys: [{ source: 'a', id: '1' }] },
      { typename: PERSON, keys: [{ source: 'b', id: '2' }] },
      {
        typename: PERSON,
        keys: [
          { source: 'a', id: '1' },
          { source: 'c', id: '3' },
        ],
      },
      { typename: PERSON, keys: [{ source: 'c', id: '3' }] },
    ]);
    expect(groups).toEqual([[0, 2, 3], [1]]);
  });

  test('a key joins nothing across types, and an entry with no key stands alone', ({ expect }) => {
    const groups = matchKeys([
      { typename: PERSON, keys: [{ source: 'a', id: '1' }] },
      { typename: 'example.type.repo', keys: [{ source: 'a', id: '1' }] },
      { typename: PERSON, keys: [] },
      { typename: PERSON, keys: [] },
    ]);
    expect(groups).toEqual([[0], [1], [2], [3]]);
  });

  test('the same id of another source joins nothing', ({ expect }) => {
    const groups = matchKeys([
      { typename: PERSON, keys: [{ source: 'a', id: '1' }] },
      { typename: PERSON, keys: [{ source: 'b', id: '1' }] },
    ]);
    expect(groups).toEqual([[0], [1]]);
  });
});

describe('mapTypeRow', () => {
  test('splits one row into the fields of the object and those of a facet', ({ expect }) => {
    const part = mapTypeRow(hr, people, ada);
    expect(fieldsOf(part.fields)).toEqual({
      'fullName': 'Ada Quill',
      'emails.0.label': 'work',
      'emails.0.value': 'ada@example.org',
    });
    expect(part.facets).toHaveLength(1);
    expect(part.facets[0]).toMatchObject({ facet: PAY, resource: 'hr:pay' });
    expect(fieldsOf(part.facets[0].fields)).toEqual({ salary: 100, currency: 'EUR' });
    expect(part.resource).toBe('hr:staff');
  });

  test('gives the row every key it has a value for, with the bare id', ({ expect }) => {
    expect(mapTypeRow(hr, people, ada).keys.map(({ source, id }) => [source, id])).toEqual([
      ['hr.example', 'p1'],
      ['code.example', 'adaq'],
    ]);
    expect(mapTypeRow(hr, people, { ...ada, login: null }).keys.map(({ source }) => source)).toEqual(['hr.example']);
  });

  test('notes the mount, table and column of each value, and which may be written', ({ expect }) => {
    const part = mapTypeRow(hr, people, ada);
    expect(part.fields[0].origin).toEqual({
      kind: 'orm',
      mount: 'hr',
      source: 'hr.example',
      table: 'people',
      column: 'name',
      writable: false,
    });
    expect(part.facets[0].fields[0].origin).toMatchObject({ column: 'salary', facet: PAY, writable: true });
    expect(part.facets[0].fields[1].origin).toMatchObject({ column: 'currency', writable: false });
  });

  test('a key of several columns joins them', ({ expect }) => {
    const [change] = code.types;
    const part = mapTypeRow(code, change, { repo: 'r1', number: 7, title: 't', author: 'adaq', reviewer: null });
    expect(part.keys).toMatchObject([{ source: 'code.example', id: 'r1/7' }]);
    expect(part.resource).toBe('code:repo:r1');
    expect(part.fields.map(({ path, ref }) => [path, ref?.id])).toEqual([
      ['title', undefined],
      ['author', 'adaq'],
    ]);
  });
});

describe('mapFacetRow', () => {
  test('gives a facet and its key, and no field of the object', ({ expect }) => {
    const part = mapFacetRow(code, users, { login: 'adaq', name: 'ada-on-code' });
    expect(part).toMatchObject({ typename: PERSON, kind: 'facet', resource: 'code:users' });
    expect(part.keys).toMatchObject([{ source: 'code.example', id: 'adaq' }]);
    expect(fieldsOf(part.facets[0].fields)).toEqual({ login: 'adaq' });
    expect(part.fields).toEqual([]);
  });
});

describe('assemble and project', () => {
  const assembled = assemble(sources);
  const person = (name: string) => {
    const found = assembled
      .filter(({ typename }) => typename === PERSON)
      .map((object) => project(object))
      .find((object) => object && fieldsOf(object.fields).fullName === name);
    if (!found) {
      throw new Error(`no person ${name}`);
    }
    return found;
  };

  test('rows of two mounts that share a key are one object with both keys and both facets', ({ expect }) => {
    expect(assembled.filter(({ typename }) => typename === PERSON)).toHaveLength(3);
    const found = person('Ada Quill');
    expect(found.keys.map(({ source, id }) => `${source}:${id}`)).toEqual(['hr.example:p1', 'code.example:adaq']);
    expect(found.facets.map(({ facet }) => facet)).toEqual([PAY, ACCOUNT]);
  });

  test('a facet row that matches no object makes one with the facet, its key and no core fields', ({ expect }) => {
    const ghost = assembled
      .map((object) => project(object))
      .find((object) => object?.keys.some(({ id }) => id === 'ghost'));
    expect(ghost?.fields).toEqual([]);
    expect(ghost?.keys.map(({ source, id }) => `${source}:${id}`)).toEqual(['code.example:ghost']);
    expect(ghost?.facets.map(({ facet }) => facet)).toEqual([ACCOUNT]);
  });

  test('a facet the reader may not read is absent and named as withheld', ({ expect }) => {
    const access: Access = { part: () => true, facet: (_, facet) => facet.resource !== 'hr:pay' };
    const [ada] = assembled.map((object) => project(object, access));
    expect(ada?.facets.map(({ facet }) => facet)).toEqual([ACCOUNT]);
    expect(ada?.withheld).toEqual([PAY]);
  });

  test('an object of which the reader may read nothing is not there', ({ expect }) => {
    const access: Access = { part: () => false, facet: () => false };
    expect(assembled.map((object) => project(object, access)).every((object) => object === undefined)).toBe(true);
  });

  test("a reader of the facet row alone gets the facet and that row's key, and no core fields", ({ expect }) => {
    const access: Access = {
      part: (part) => part.resource === 'code:users',
      facet: (_, facet) => facet.resource === 'code:users',
    };
    const [ada] = assembled.map((object) => project(object, access));
    expect(ada?.fields).toEqual([]);
    expect(ada?.keys.map(({ source }) => source)).toEqual(['code.example']);
  });
});

describe('conflicts', () => {
  const KEY = 'hr.example';
  /** A mount whose staff table gives a person a job title, found by the HR key. */
  const titles = (name: string, tag: number): Mount => ({
    name,
    label: name,
    tag,
    source: `${name}.example`,
    icon: '',
    credential: name,
    types: [
      {
        typename: PERSON,
        table: 'staff',
        keys: [
          { source: `${name}.example`, columns: ['id'] },
          { source: KEY, columns: ['hrId'] },
        ],
        resource: `${name}:staff`,
        writable: false,
        fields: [{ kind: 'column', field: 'jobTitle', column: 'title' }],
      },
    ],
  });
  const staff = (name: string, tag: number, title: string): MountSource => ({
    mount: titles(name, tag),
    tables: { staff: [{ id: `${name}-1`, hrId: 'p1', title }] },
  });
  const one = (given: readonly MountSource[], access?: Access) => {
    const assembled = assemble(given);
    if (assembled.length !== 1) {
      throw new Error(`${assembled.length} objects`);
    }
    return project(assembled[0], access);
  };

  test('the mount of the lower tag gives the field, in whatever order the mounts are listed', ({ expect }) => {
    const [first, second] = [staff('one', 1, 'Engineer'), staff('two', 2, 'Developer')];
    for (const given of [
      [first, second],
      [second, first],
    ]) {
      const object = one(given);
      expect(fieldsOf(object?.fields ?? [])).toEqual({ jobTitle: 'Engineer' });
      expect(object?.conflicts).toHaveLength(1);
      expect(object?.conflicts[0]).toMatchObject({ field: 'jobTitle', origin: { mount: 'two', column: 'title' } });
      expect(object?.conflicts.map(conflictValue)).toEqual(['Developer']);
    }
  });

  test('equal values are no conflict', ({ expect }) => {
    expect(one([staff('one', 1, 'Engineer'), staff('two', 2, 'Engineer')])?.conflicts).toEqual([]);
  });

  test('a reader who may not read the value in use gets no other in its place', ({ expect }) => {
    const access: Access = { part: ({ resource }) => resource === 'two:staff', facet: () => true };
    const object = one([staff('one', 1, 'Engineer'), staff('two', 2, 'Developer')], access);
    expect(object?.fields).toEqual([]);
    expect(object?.conflicts.map(conflictValue)).toEqual(['Developer']);
  });

  test('a value the reader may not read is no conflict of theirs', ({ expect }) => {
    const access: Access = { part: ({ resource }) => resource === 'one:staff', facet: () => true };
    const object = one([staff('one', 1, 'Engineer'), staff('two', 2, 'Developer')], access);
    expect(fieldsOf(object?.fields ?? [])).toEqual({ jobTitle: 'Engineer' });
    expect(object?.conflicts).toEqual([]);
  });

  test('of several rows of a facet table the first by key id is the facet, and the others are conflicts', ({
    expect,
  }) => {
    const accounts: Mount = {
      ...code,
      types: [],
      facets: [
        {
          ...users,
          keys: [
            { source: 'code.example', columns: ['login'] },
            { source: KEY, columns: ['hrId'] },
          ],
        },
      ],
    };
    // As text, `a10` is before `a9`.
    const rows = ['a9', 'b1', 'a10'].map((login) => ({ login, hrId: 'p1' }));
    const object = one([{ mount: accounts, tables: { users: rows } }]);
    expect(object?.facets.map(({ facet, fields }) => [facet, fieldsOf(fields)])).toEqual([[ACCOUNT, { login: 'a10' }]]);
    expect(object?.conflicts.map(conflictValue)).toEqual([{ login: 'a9' }, { login: 'b1' }]);
    expect(object?.conflicts[0]).toMatchObject({ facet: ACCOUNT, origin: { mount: 'code', table: 'users' } });
  });

  test('refs by two keys of one object are no conflict', ({ expect }) => {
    const change = (name: string, tag: number, source: string, author: string): MountSource => ({
      mount: {
        ...titles(name, tag),
        types: [
          {
            typename: 'example.type.change',
            table: 'changes',
            keys: [{ source: 'code.example', columns: ['id'] }],
            resource: 'code',
            writable: false,
            fields: [{ kind: 'ref', field: 'author', columns: ['author'], target: PERSON, source }],
          },
        ],
      },
      tables: { changes: [{ id: 'c1', author }] },
    });
    const conflictsWith = (login: string) =>
      link(
        assemble([...sources, change('three', 3, 'code.example', 'adaq'), change('four', 4, 'hr.example', login)]).map(
          (object) => project(object),
        ),
      ).flatMap((object) => object?.conflicts ?? []);
    expect(conflictsWith('p1')).toEqual([]);
    expect(conflictsWith('p2').map(conflictValue)).toEqual([{ source: 'hr.example', id: 'p2' }]);
  });

  test('the first key is that of the mount of the lowest tag that has a row for the object', ({ expect }) => {
    const [ada] = assemble([...sources].reverse()).filter(({ parts }) => parts.some(({ tag }) => tag === 1));
    expect(firstKey(ada)).toEqual({ source: 'hr.example', id: expect.stringMatching(/^p/) });
    const [alone] = assemble(sources.slice(1)).filter(({ typename }) => typename === PERSON);
    expect(firstKey(alone)).toEqual({ source: 'code.example', id: 'adaq' });
  });
});

describe('link', () => {
  const projected = assemble(sources).map((object) => project(object));
  const linked = link(projected);
  const titled = (title: string) => linked.findIndex((object) => object && fieldsOf(object.fields).title === title);

  test('a ref lands on the one object that carries its key, whichever mount gave the key', ({ expect }) => {
    const change = linked[titled('By Ada')];
    const author = change?.fields.find(({ path }) => path === 'author');
    expect(author?.target).toBeDefined();
    expect(fieldsOf(linked[author?.target ?? -1]?.fields ?? []).fullName).toBe('Ada Quill');
  });

  test('an optional ref to nothing is dropped, and an object with any other ref to nothing is left out', ({
    expect,
  }) => {
    expect(linked[titled('By Ada')]?.fields.map(({ path }) => path)).toEqual(['title', 'author']);
    expect(titled('By nobody')).toBe(-1);
    expect(linked).toHaveLength(projected.length);
  });
});

describe('toProps', () => {
  test('builds lists and structs from paths, and asks for each ref', ({ expect }) => {
    const props = toProps(
      [
        { path: 'emails.0.label', value: 'work', origin: { kind: 'first-party' } },
        { path: 'emails.0.value', value: 'a@example.org', origin: { kind: 'first-party' } },
        { path: 'assignee.contact', value: undefined, target: 4, origin: { kind: 'first-party' } },
      ],
      (target) => `ref:${target}`,
    );
    expect(props).toEqual({
      emails: [{ label: 'work', value: 'a@example.org' }],
      assignee: { contact: 'ref:4' },
    });
  });
});
