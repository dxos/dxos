//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { EID } from '@dxos/keys';

import * as Mount from '../Mount.ts';
import * as Row from '../Row.ts';
import * as RowId from '../RowId.ts';
import { selectOf, toRow } from './record.ts';

const mapping = (fields: readonly Mount.FieldMapping[], extra: Partial<Mount.TypeMapping> = {}): Mount.TypeMapping => ({
  typename: 'org.dxos.type.person',
  version: '0.1.0',
  table: 'authors',
  id: { kind: 'column', columns: ['id'] },
  writable: false,
  fields,
  ...extra,
});

const column = (path: string): Mount.FieldMapping => ({ kind: 'column', field: 'fullName', column: path });

const ref = (path: string, many: boolean): Mount.FieldMapping => ({
  kind: 'ref',
  field: 'organization',
  columns: [path],
  target: 'org.dxos.type.organization',
  many,
});

describe('selectOf', () => {
  test('lists the first segment of every path, id columns first', () => {
    expect(
      selectOf(mapping([column('display_name'), column('last_known_institutions.0.id'), column('ids.ror')])),
    ).toEqual(['id', 'display_name', 'last_known_institutions', 'ids']);
  });

  test('leaves out a detail field, unless the read is whole or the field is kept', () => {
    const fields: Mount.FieldMapping[] = [
      { kind: 'column', field: 'name', column: 'display_name' },
      { kind: 'column', field: 'summary', column: 'abstract', detail: true },
    ];
    expect(selectOf(mapping(fields))).toEqual(['id', 'display_name']);
    expect(selectOf(mapping(fields), true)).toEqual(['id', 'display_name', 'abstract']);
    expect(selectOf(mapping(fields), false, new Set(['summary']))).toEqual(['id', 'display_name', 'abstract']);
  });

  test('covers every mapping kind and the row version, each segment once', () => {
    const fields: Mount.FieldMapping[] = [
      { kind: 'concat', field: 'fullName', columns: ['names.given', 'names.family'], separator: ' ' },
      { kind: 'enum', field: 'status', column: 'status', values: [] },
      { kind: 'const', field: 'source', value: 'openalex' },
      ref('authorships.*.author.id', true),
      column('id'),
    ];
    expect(selectOf(mapping(fields, { rowVersion: { kind: 'column', column: 'updated_date' } }))).toEqual([
      'id',
      'names',
      'status',
      'authorships',
      'updated_date',
    ]);
  });
});

describe('toRow', () => {
  test('reads a nested path, keyed as the mapping writes it', () => {
    const record = { id: 'A1', last_known_institutions: [{ id: 'I1' }] };
    expect(toRow(mapping([column('last_known_institutions.0.id')]), record)).toEqual({
      'id': 'A1',
      'last_known_institutions.0.id': 'I1',
    });
  });

  test('gives null for a path whose value is missing or null', () => {
    const fields = [column('missing'), column('empty'), column('ids.ror'), column('list.0.id'), column('name.first')];
    expect(toRow(mapping(fields), { id: 'A1', empty: null, list: [], name: 'Ada' })).toEqual({
      'id': 'A1',
      'missing': null,
      'empty': null,
      'ids.ror': null,
      'list.0.id': null,
      'name.first': null,
    });
  });

  test('gives every value a `*` yields for a many ref, in order, without the missing ones', () => {
    const record = {
      id: 'W1',
      authorships: [{ author: { id: 'A2' } }, { author: null }, {}, null, { author: { id: 'A1' } }],
    };
    expect(toRow(mapping([ref('authorships.*.author.id', true)]), record)['authorships.*.author.id']).toEqual([
      'A2',
      'A1',
    ]);
  });

  test('gives null for a `*` over anything but an array', () => {
    const fields = [ref('authorships.*.author.id', true)];
    expect(toRow(mapping(fields), { id: 'W1' })['authorships.*.author.id']).toBeNull();
    expect(toRow(mapping(fields), { id: 'W1', authorships: { author: 1 } })['authorships.*.author.id']).toBeNull();
  });

  test('gives null for a `*` outside a many ref, or a second `*`', () => {
    const record = { id: 'W1', list: [{ id: 'I1', list: [{ id: 'I2' }] }] };
    expect(toRow(mapping([column('list.*.id')]), record)['list.*.id']).toBeNull();
    expect(toRow(mapping([ref('list.*.id', false)]), record)['list.*.id']).toBeNull();
    expect(toRow(mapping([ref('list.*.list.*.id', true)]), record)['list.*.list.*.id']).toBeNull();
  });

  test('gives null for a path that names a prototype or an inherited property', () => {
    const record = { id: 'A1', nested: {} };
    const row = toRow(
      mapping([column('__proto__'), column('nested.constructor.name'), column('nested.toString')]),
      record,
    );
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect(Object.entries(row)).toEqual([
      ['id', 'A1'],
      ['__proto__', null],
      ['nested.constructor.name', null],
      ['nested.toString', null],
    ]);
  });

  test('gives a row that `Row.toEchoJson` builds an object from', async () => {
    const institutions: Mount.TypeMapping = {
      typename: 'org.dxos.type.organization',
      version: '0.1.0',
      table: 'institutions',
      id: { kind: 'integer', columns: ['id'], strip: 'https://openalex.org/I' },
      writable: false,
      fields: [],
    };
    const authors = mapping(
      [
        column('display_name'),
        ref('last_known_institutions.0.id', false),
        { ...ref('affiliations.*.institution.id', true), field: 'affiliations' },
      ],
      { id: { kind: 'integer', columns: ['id'], strip: 'https://openalex.org/A' } },
    );
    const mount: Mount.Mount = { name: 'openalex', source: 'openalex', tag: 1, types: [authors, institutions] };
    const record = {
      id: 'https://openalex.org/A42',
      display_name: 'Ada Lovelace',
      last_known_institutions: [{ id: 'https://openalex.org/I7' }],
      affiliations: [
        { institution: { id: 'https://openalex.org/I7' } },
        { institution: { id: 'https://openalex.org/I8' } },
      ],
    };

    const json = await EffectEx.runPromise(Row.toEchoJson(mount, authors, toRow(authors, record), { mounts: [] }));
    const refTo = async (key: bigint) => ({
      '/': EID.make({ entityId: await EffectEx.runPromise(RowId.encode(mount, institutions, [key])) }),
    });
    expect(json).toMatchObject({
      'id': await EffectEx.runPromise(RowId.encode(mount, authors, [42n])),
      '@meta': { keys: [{ source: 'openalex', id: 'authors/42' }] },
      'fullName': 'Ada Lovelace',
      'organization': await refTo(7n),
      'affiliations': [await refTo(7n), await refTo(8n)],
    });
  });
});
