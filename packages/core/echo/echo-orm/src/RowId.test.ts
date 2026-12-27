//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { EntityId } from '@dxos/keys';

import * as Mount from './Mount.ts';
import * as RowId from './RowId.ts';

const mapping = (table: string, kind: Mount.IdStrategy['kind'], columns: string[]): Mount.TypeMapping => ({
  typename: `org.dxos.type.${table}`,
  version: '0.1.0',
  table,
  id: { kind, columns },
  writable: false,
  fields: [],
});

const contacts = mapping('contacts', 'integer', ['contact_id']);
const organizations = mapping('organizations', 'integer', ['org_id']);
const crm: Mount.Mount = { name: 'crm', source: 'crm', tag: 1, types: [contacts, organizations] };

const deals = mapping('deals', 'hash', ['region', 'number']);
const archive = mapping('archive', 'hash', ['region', 'number']);
const notes = mapping('notes', 'column', ['id']);
const sales: Mount.Mount = { name: 'sales', source: 'sales', tag: 2, types: [deals, archive, notes] };

const run = EffectEx.runPromise;

describe('RowId', () => {
  test.each([0n, 1n, -1n, 9007199254740993n, 2n ** 63n - 1n, -(2n ** 63n)])(
    'integer id round-trips %s',
    async (key) => {
      const id = await run(RowId.encode(crm, contacts, [key]));
      expect(EntityId.isValid(id)).toBe(true);
      expect(RowId.decodeInteger([crm, sales], id)).toEqual({ mount: crm, mapping: contacts, key: [key] });
    },
  );

  test.each([2n ** 63n, -(2n ** 63n) - 1n])('integer key %s outside int64 dies', async (key) => {
    await expect(run(RowId.encode(crm, contacts, [key]))).rejects.toThrow(
      `contacts is not a signed 64-bit integer: ${key}`,
    );
  });

  test('an integer key that is not a bigint dies', async ({ expect }) => {
    await expect(run(RowId.encode(crm, contacts, ['42']))).rejects.toThrow(/contacts.*42/);
  });

  test('an integer id is stable', async ({ expect }) => {
    expect(await run(RowId.encode(crm, contacts, [42n]))).toBe('0000003KPWQ3R000000000001A');
  });

  test('a table tag is FNV-1a of the name', ({ expect }) => {
    expect(RowId.tableTag('')).toBe(0x811c9dc5);
    expect(RowId.tableTag('a')).toBe(0xe40c292c);
    expect(RowId.tableTag('foobar')).toBe(0xbf9cf968);
  });

  test('a random id does not decode', ({ expect }) => {
    expect(RowId.decodeInteger([crm], EntityId.random())).toBeUndefined();
  });

  test('an integer id of an unknown mount or table does not decode', async ({ expect }) => {
    const id = await run(RowId.encode(crm, contacts, [42n]));
    expect(RowId.decodeInteger([sales], id)).toBeUndefined();
    expect(RowId.decodeInteger([{ ...crm, types: [organizations] }], id)).toBeUndefined();
    expect(RowId.decodeInteger([crm], 'not-an-id')).toBeUndefined();
  });

  test('a hash id is valid, stable, and differs by table', async ({ expect }) => {
    const id = await run(RowId.encode(sales, deals, ['emea', 7n]));
    expect(EntityId.isValid(id)).toBe(true);
    expect(await run(RowId.encode(sales, deals, ['emea', 7n]))).toBe(id);
    expect(await run(RowId.encode(sales, archive, ['emea', 7n]))).not.toBe(id);
    expect(RowId.decodeInteger([crm, sales], id)).toBeUndefined();
  });

  test('a hash id tells keys apart whatever characters they hold', async ({ expect }) => {
    const [first, second] = await Promise.all(
      [
        ['a\0b', 'c'],
        ['a', 'b\0c'],
      ].map((key) => run(RowId.encode(sales, deals, key))),
    );
    expect(first).not.toBe(second);
  });

  test('a column id is the column value', async ({ expect }) => {
    const value = EntityId.random();
    expect(await run(RowId.encode(sales, notes, [value]))).toBe(value);
  });

  test('a column id that is not an EntityId dies', async ({ expect }) => {
    await expect(run(RowId.encode(sales, notes, ['note-7']))).rejects.toThrow(/notes.*note-7/);
  });
});
