//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Type, URI } from '@dxos/echo';
import { Employer, HasRelationship, Milestone, Organization, Person, Task } from '@dxos/types';

import { SOURCE_PATH, TARGET_PATH } from '../SchemaDiagram/index.ts';
import {
  type BrowserItem,
  type BrowserState,
  createBrowser,
  describeSource,
  getColumnOptions,
  getColumnTypenames,
  getSourceId,
  pickSource,
  reconcileBrowser,
  selectCard,
  selectRef,
  setFilter,
} from './browser-model.ts';

const TYPES = [
  Organization.Organization,
  Person.Person,
  Task.Task,
  Milestone.Milestone,
  Employer.Employer,
  HasRelationship.HasRelationship,
];

const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);
const TASK = Type.getTypename(Task.Task);
const EMPLOYER = Type.getTypename(Employer.Employer);
const RELATIONSHIP = Type.getTypename(HasRelationship.HasRelationship);

const item = (id: string, typename: string, refs: string[] = []): BrowserItem => ({
  id,
  uri: URI.make(`echo:///${id}`),
  typename,
  refs,
});

const cyberdyne = item('cyberdyne', ORGANIZATION);
const initech = item('initech', ORGANIZATION);
const ada = item('ada', PERSON, ['organization']);
const bob = item('bob', PERSON);

const PEOPLE_OF = { kind: 'incoming', typename: PERSON, path: 'organization' } as const;

const idsOf = (typenames: string[]) => getColumnOptions(TYPES, typenames).map(({ id }) => id);
const sourcesOf = ({ columns }: BrowserState) => columns.map(({ source }) => source && getSourceId(source));

describe('getColumnOptions', () => {
  test('the first column offers every object type, by name', ({ expect }) => {
    const options = getColumnOptions(TYPES);
    expect(options.map(({ group, label }) => [group, label])).toEqual([
      ['types', 'Milestone'],
      ['types', 'Organization'],
      ['types', 'Person'],
      ['types', 'Task'],
    ]);
    expect(options[1]).toMatchObject({ icon: 'ph--building-office--regular' });
  });

  test('a later column offers the refs of the type, what refers to it, and its relations', ({ expect }) => {
    expect(idsOf([ORGANIZATION])).toEqual([`incoming:${PERSON}#organization`, `relation:${EMPLOYER}#target`]);
    const person = getColumnOptions(TYPES, [PERSON]);
    expect(person.find(({ id }) => id === 'ref:organization')).toMatchObject({
      group: 'refs',
      label: 'Employer',
      type: 'Organization',
      icon: 'ph--building-office--regular',
    });
    expect(person.filter(({ group }) => group === 'relations').map(({ id, label }) => [id, label])).toEqual([
      [`relation:${EMPLOYER}#source`, 'Employer → Organization'],
      [`relation:${RELATIONSHIP}#source`, 'HasRelationship → Person'],
      [`relation:${RELATIONSHIP}#target`, 'HasRelationship ← Person'],
    ]);
  });

  test('names the property through which another type refers to it', ({ expect }) => {
    expect(getColumnOptions(TYPES, [ORGANIZATION])[0]).toMatchObject({
      group: 'incoming',
      label: 'Employer',
      type: 'Person',
    });
  });

  test('a type that refers to itself is reached both ways', ({ expect }) => {
    expect(idsOf([TASK])).toEqual(expect.arrayContaining(['ref:subtasks', `incoming:${TASK}#subtasks`]));
  });

  test('a relation offers its ends as refs', ({ expect }) => {
    expect(idsOf([EMPLOYER])).toEqual([`ref:${SOURCE_PATH}`, `ref:${TARGET_PATH}`]);
  });

  test('objects of several types offer what any of them has, once', ({ expect }) => {
    const ids = idsOf([ORGANIZATION, PERSON]);
    expect(ids).toEqual(expect.arrayContaining(['ref:organization', `incoming:${PERSON}#organization`]));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('selectCard', () => {
  const start = createBrowser(ORGANIZATION);

  test('opens a column on what refers to an object that has no refs', ({ expect }) => {
    const state = selectCard(start, 0, cyberdyne, { types: TYPES });
    expect(state.columns[0].selection).toEqual([cyberdyne]);
    expect(state.columns[1]).toEqual({ source: PEOPLE_OF, filter: '', selection: [] });
  });

  test('prefers a ref that the object has set', ({ expect }) => {
    const people = createBrowser(PERSON);
    expect(sourcesOf(selectCard(people, 0, ada, { types: TYPES }))[1]).toBe('ref:organization');
    expect(sourcesOf(selectCard(people, 0, bob, { types: TYPES }))[1]).not.toBe('ref:organization');
  });

  test('keeps the source of the next column, and drops the columns after it', ({ expect }) => {
    const relation = { kind: 'relation', typename: EMPLOYER, end: 'target' } as const;
    let state = pickSource(selectCard(start, 0, cyberdyne, { types: TYPES }), 1, relation);
    state = selectCard(state, 1, item('job', EMPLOYER, [SOURCE_PATH, TARGET_PATH]), { types: TYPES });
    expect(state.columns).toHaveLength(3);
    state = selectCard(state, 0, initech, { types: TYPES });
    expect(state.columns).toHaveLength(2);
    expect(state.columns[1]).toEqual({ source: relation, filter: '', selection: [] });
  });

  test('a relation leads to its other end', ({ expect }) => {
    const relation = { kind: 'relation', typename: EMPLOYER, end: 'target' } as const;
    const state = pickSource(selectCard(start, 0, cyberdyne, { types: TYPES }), 1, relation);
    const job = item('job', EMPLOYER, [SOURCE_PATH, TARGET_PATH]);
    expect(sourcesOf(selectCard(state, 1, job, { types: TYPES }))[2]).toBe(`ref:${SOURCE_PATH}`);
  });

  test('additive selection adds and removes, in the order of the clicks', ({ expect }) => {
    let state = selectCard(start, 0, initech, { types: TYPES });
    state = selectCard(state, 0, cyberdyne, { types: TYPES, additive: true });
    expect(state.columns[0].selection.map(({ id }) => id)).toEqual(['initech', 'cyberdyne']);
    state = selectCard(state, 0, initech, { types: TYPES, additive: true });
    expect(state.columns[0].selection.map(({ id }) => id)).toEqual(['cyberdyne']);
    state = selectCard(state, 0, cyberdyne, { types: TYPES, additive: true });
    expect(state.columns).toEqual([start.columns[0]]);
  });

  test('selecting the only selected object again clears the selection and drops the columns after it', ({ expect }) => {
    let state = setFilter(start, 0, 'cyber');
    state = selectCard(selectCard(state, 0, cyberdyne, { types: TYPES }), 1, ada, { types: TYPES });
    expect(state.columns).toHaveLength(3);
    expect(selectCard(state, 1, ada, { types: TYPES }).columns).toEqual([
      state.columns[0],
      { source: PEOPLE_OF, filter: '', selection: [] },
    ]);
    expect(selectCard(state, 0, cyberdyne, { types: TYPES })).toEqual(setFilter(start, 0, 'cyber'));
  });

  test('selecting one of several selected objects leaves just that one', ({ expect }) => {
    let state = selectCard(start, 0, initech, { types: TYPES });
    state = selectCard(state, 0, cyberdyne, { types: TYPES, additive: true });
    state = selectCard(state, 0, initech, { types: TYPES });
    expect(state.columns[0].selection).toEqual([initech]);
    expect(state.columns).toHaveLength(2);
  });

  test('opens no column when nothing leads on', ({ expect }) => {
    expect(selectCard(start, 0, cyberdyne, { types: [Organization.Organization] }).columns).toHaveLength(1);
  });
});

describe('selectRef', () => {
  test('shows the ref in the next column and drops the rest', ({ expect }) => {
    let state = selectCard(createBrowser(ORGANIZATION), 0, cyberdyne, { types: TYPES });
    state = selectRef(state, 1, ada, 'organization');
    expect(state.columns[1]).toMatchObject({ selection: [ada], selectedRef: { id: 'ada', path: 'organization' } });
    expect(sourcesOf(state)).toEqual([`type:${ORGANIZATION}`, `incoming:${PERSON}#organization`, 'ref:organization']);
    state = selectRef(state, 1, bob, 'organization');
    expect(state.columns[1].selection).toEqual([bob]);
    expect(state.columns).toHaveLength(3);
  });

  test('selecting the selected ref again clears the selection and drops the column it opened', ({ expect }) => {
    const people = createBrowser(PERSON);
    const state = selectRef(people, 0, ada, 'organization');
    expect(selectRef(state, 0, ada, 'organization')).toEqual(people);
  });

  test('selecting the card takes the selection back from the ref', ({ expect }) => {
    const state = selectRef(createBrowser(PERSON), 0, ada, 'organization');
    const { columns } = selectCard(state, 0, ada, { types: TYPES });
    expect(columns[0].selectedRef).toBeUndefined();
    expect(columns[0].selection).toEqual([ada]);
  });
});

describe('pickSource and setFilter', () => {
  test('a new source clears the column and drops those after it', ({ expect }) => {
    let state = selectCard(createBrowser(ORGANIZATION), 0, cyberdyne, { types: TYPES });
    state = pickSource(setFilter(state, 0, 'cyber'), 0, { kind: 'type', typename: PERSON });
    expect(state).toEqual(createBrowser(PERSON));
  });

  test('picking the ref by name takes the selection back from the row of one card', ({ expect }) => {
    const state = selectRef(createBrowser(PERSON), 0, ada, 'organization');
    expect(pickSource(state, 1, PEOPLE_OF).columns[0].selectedRef).toBeUndefined();
  });

  test('a filter keeps the selection and what it leads to', ({ expect }) => {
    const state = selectCard(createBrowser(ORGANIZATION), 0, cyberdyne, { types: TYPES });
    const filtered = setFilter(state, 0, 'ini');
    expect(filtered.columns[0]).toEqual({ ...state.columns[0], filter: 'ini' });
    expect(filtered.columns[1]).toEqual(state.columns[1]);
  });
});

describe('reconcileBrowser', () => {
  const state = selectCard(createBrowser(ORGANIZATION), 0, cyberdyne, { types: TYPES });
  const without = (typename: string) => TYPES.filter((type) => Type.getTypename(type) !== typename);

  test('keeps a state whose types are all known', ({ expect }) => {
    expect(reconcileBrowser(state, TYPES)).toBe(state);
  });

  test('closes the columns from the one whose type is gone, and clears the selection that led to it', ({ expect }) => {
    expect(sourcesOf(state)).toEqual([`type:${ORGANIZATION}`, `incoming:${PERSON}#organization`]);
    expect(reconcileBrowser(state, without(PERSON))).toEqual(createBrowser(ORGANIZATION));
  });

  test('has no state to keep when the type of the first column is gone', ({ expect }) => {
    expect(reconcileBrowser(state, without(ORGANIZATION))).toBeUndefined();
    expect(reconcileBrowser(setFilter(createBrowser(), 0, 'ada'), TYPES)).toBeUndefined();
  });
});

describe('getColumnTypenames', () => {
  test('are those of the selected objects, in order', ({ expect }) => {
    const state = selectCard(createBrowser(ORGANIZATION), 0, cyberdyne, { types: TYPES });
    expect(getColumnTypenames(state, 0)).toBeUndefined();
    expect(getColumnTypenames(state, 1)).toEqual([ORGANIZATION]);
    expect(describeSource(TYPES, getColumnTypenames(state, 1), PEOPLE_OF)?.type).toBe('Person');
  });
});
