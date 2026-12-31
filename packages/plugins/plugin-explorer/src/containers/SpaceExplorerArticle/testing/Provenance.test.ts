//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Annotation, Obj } from '@dxos/echo';
import { Person } from '@dxos/types';

import { Compensation, PersonRemarks } from './alienlabs/types.ts';
import { FIRST_PARTY, type Origin } from './mapping.ts';
import * as Provenance from './Provenance.ts';

const column = (name: string | undefined, facet?: string): Origin => ({
  kind: 'orm',
  mount: 'directory',
  source: 'directory.alienlabs.io',
  table: 'people',
  ...(name !== undefined && { column: name }),
  ...(facet && { facet }),
  writable: false,
});

const recorded = Provenance.record({
  fields: [
    { path: 'fullName', value: 'Ada Quill', origin: column('fullName') },
    { path: 'emails.0.label', value: 'work', origin: column(undefined) },
    { path: 'emails.0.value', value: 'ada@example.org', origin: column('email') },
    { path: 'nickname', value: 'Quill', origin: FIRST_PARTY },
  ],
  facets: [
    {
      facet: Compensation.id,
      origin: column(undefined, Compensation.id),
      fields: [{ path: 'band', value: 'IC3', origin: column('band', Compensation.id) }],
    },
    { facet: PersonRemarks.id, origin: FIRST_PARTY, fields: [{ path: 'text', value: 'hi', origin: FIRST_PARTY }] },
  ],
  keys: [
    { source: 'directory.alienlabs.io', id: 'emp_ada', origin: column('id') },
    { source: 'example.org', id: 'ada', origin: FIRST_PARTY },
  ],
  conflicts: [
    {
      field: 'jobTitle',
      origin: column('title'),
      fields: [{ path: 'jobTitle', value: 'Analyst', origin: column('title') }],
    },
    {
      facet: Compensation.id,
      origin: column(undefined, Compensation.id),
      fields: [{ path: 'band', value: 'IC4', origin: column('band', Compensation.id) }],
    },
  ],
});

describe('Provenance.record', () => {
  test('notes what mounts gave, and nothing of what was written in the graph', ({ expect }) => {
    expect(Object.keys(recorded.fields)).toEqual(['fullName', 'emails']);
    expect(Object.keys(recorded.facets)).toEqual([Compensation.id]);
    expect(Object.keys(recorded.keys)).toEqual(['directory.alienlabs.io emp_ada']);
  });

  test('credits a field of several paths to the column that was read, not to a constant', ({ expect }) => {
    expect(recorded.fields.emails.column).toBe('email');
  });
});

describe('Provenance.resolve', () => {
  const provenance = Provenance.resolve(recorded, {
    fields: ['fullName', 'emails', 'nickname'],
    facets: { [Compensation.id]: ['band'], [PersonRemarks.id]: ['text'] },
    keys: [
      { source: 'directory.alienlabs.io', id: 'emp_ada' },
      { source: 'example.org', id: 'ada' },
    ],
  });

  test('a field a mount gave names its mount, key source, table and column', ({ expect }) => {
    expect(provenance.fields.fullName).toEqual(column('fullName'));
  });

  test('whatever the record does not name is first-party', ({ expect }) => {
    expect(provenance.fields.nickname).toEqual(FIRST_PARTY);
    expect(provenance.facets[PersonRemarks.id]).toEqual({ origin: FIRST_PARTY, fields: { text: FIRST_PARTY } });
    expect(provenance.keys[1].origin).toEqual(FIRST_PARTY);
    expect(Provenance.resolve(undefined, { fields: ['name'], facets: {}, keys: [] }).fields.name).toEqual(FIRST_PARTY);
  });

  test('a facet and each of its fields carry the facet id', ({ expect }) => {
    expect(provenance.facets[Compensation.id].origin).toMatchObject({ kind: 'orm', table: 'people' });
    expect(provenance.facets[Compensation.id].fields.band).toEqual(column('band', Compensation.id));
  });
});

describe('Provenance.of', () => {
  test('reads the record off an object and covers every field, facet and key it has', ({ expect }) => {
    const person = Person.make({
      [Obj.Meta]: { keys: [{ source: 'directory.alienlabs.io', id: 'emp_ada' }] },
      fullName: 'Ada Quill',
      nickname: 'Quill',
    });
    Obj.update(person, (person) => {
      Compensation.put(person, { band: 'IC3', baseSalary: 1, currency: 'EUR', equity: 0 });
      PersonRemarks.put(person, { text: 'hi', tags: [] });
      Annotation.set(person, Provenance.RecordAnnotation, recorded);
    });

    const provenance = Provenance.of(person);
    expect(provenance.fields.fullName).toMatchObject({ kind: 'orm', mount: 'directory', column: 'fullName' });
    expect(provenance.fields.nickname).toEqual(FIRST_PARTY);
    expect(Object.keys(provenance.facets).sort()).toEqual([Compensation.id, PersonRemarks.id].sort());
    expect(provenance.facets[Compensation.id].fields.band).toMatchObject({ kind: 'orm', column: 'band' });
    expect(provenance.facets[Compensation.id].fields.equity).toEqual({ kind: 'first-party' });
    expect(provenance.facets[PersonRemarks.id].origin).toEqual(FIRST_PARTY);
    expect(provenance.keys).toEqual([{ source: 'directory.alienlabs.io', id: 'emp_ada', origin: column('id') }]);
    expect(provenance.conflicts).toEqual([
      { field: 'jobTitle', value: 'Analyst', origin: column('title') },
      { facet: Compensation.id, value: { band: 'IC4' }, origin: column(undefined, Compensation.id) },
    ]);
    // The record is kept beside the object, not in it.
    expect(Object.keys(person)).not.toContain('provenance');
  });
});
