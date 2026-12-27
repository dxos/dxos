//
// Copyright 2026 DXOS.org
//

// @vitest-environment node

import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { DXN, Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';

import { moveItems } from './move-items.ts';
import { type Move } from './types.ts';

type Item = { id?: string; label: string };

const items = (labels: string): Item[] =>
  // Upper case stands for an item whose id is not known, such as a ref that has not loaded.
  [...labels].map((label) => ({ id: label === label.toLowerCase() ? label : undefined, label }));

const labels = (items: Item[]) => items.map(({ label }) => label).join('');

const getId = (item: Item) => item.id;

class TestList extends Type.makeObject<TestList>(DXN.make('com.example.type.testList', '0.1.0'))(
  Schema.Struct({
    refs: Schema.Array(Ref.Ref(TestSchema.Person)),
    structs: Schema.Array(Schema.Struct({ label: Schema.String, person: Ref.Ref(TestSchema.Person) })),
  }),
) {}

describe('moveItems', () => {
  test.each<[string, string, Move, string]>([
    ['down', 'abcd', { id: 'a', before: 'd' }, 'bcad'],
    ['up', 'abcd', { id: 'd', before: 'b' }, 'adbc'],
    ['to the start', 'abcd', { id: 'c', before: 'a' }, 'cabd'],
    ['to the end', 'abcd', { id: 'a' }, 'bcda'],
    ['past a hidden item', 'aXbc', { id: 'a', before: 'c' }, 'Xbac'],
    ['next to a hidden item', 'aXbc', { id: 'c', before: 'b' }, 'aXcb'],
  ])('moves an item %s', (_, before, move, after) => {
    const list = items(before);
    expect(moveItems(list, { getId, move })).toBe(true);
    expect(labels(list)).toBe(after);
  });

  test.each<[string, string, Move]>([
    ['before its neighbour', 'abcd', { id: 'a', before: 'b' }],
    ['at the end', 'abcd', { id: 'd' }],
    ['in a list of one', 'a', { id: 'a' }],
    ['with a hidden item in between', 'aXbc', { id: 'a', before: 'b' }],
    ['with only hidden items after it', 'abX', { id: 'b' }],
  ])('writes nothing for an item already in place %s', (_, before, move) => {
    const list = items(before);
    const splice = vi.spyOn(list, 'splice');
    expect(moveItems(list, { getId, move })).toBe(true);
    expect(splice).not.toHaveBeenCalled();
    expect(labels(list)).toBe(before);
  });

  test.each<[string, Move]>([
    ['the neighbour is gone', { id: 'a', before: 'x' }],
    ['the item is its own neighbour', { id: 'a', before: 'a' }],
    ['the item is not here and cannot be inserted', { id: 'x', before: 'a' }],
  ])('writes nothing when %s', (_, move) => {
    const list = items('abc');
    expect(moveItems(list, { getId, move })).toBe(false);
    expect(labels(list)).toBe('abc');
  });

  test('inserts an item that is not here yet', () => {
    const insert = () => ({ id: 'x', label: 'x' });
    const list = items('abc');
    expect(moveItems(list, { getId, move: { id: 'x', before: 'b' }, insert })).toBe(true);
    expect(labels(list)).toBe('axbc');

    const empty: Item[] = [];
    expect(moveItems(empty, { getId, move: { id: 'x' }, insert })).toBe(true);
    expect(labels(empty)).toBe('x');
  });

  test('does not insert when the neighbour is gone', () => {
    const insert = vi.fn(() => ({ id: 'x', label: 'x' }));
    const list = items('abc');
    expect(moveItems(list, { getId, move: { id: 'x', before: 'gone' }, insert })).toBe(false);
    expect(insert).not.toHaveBeenCalled();
    expect(labels(list)).toBe('abc');
  });

  test('moves rather than inserts an item that is already here', () => {
    const insert = vi.fn(() => ({ id: 'a', label: 'a' }));
    const list = items('abc');
    expect(moveItems(list, { getId, move: { id: 'a' }, insert })).toBe(true);
    expect(insert).not.toHaveBeenCalled();
    expect(labels(list)).toBe('bca');
  });

  describe('in ECHO', () => {
    let builder: EchoTestBuilder;

    beforeEach(async () => {
      builder = await new EchoTestBuilder().open();
    });

    afterEach(async () => {
      await builder.close();
    });

    const setup = async () => {
      const { db } = await builder.createDatabase({ types: [TestList, TestSchema.Person] });
      const people = ['a', 'b', 'c', 'd'].map((name) => db.add(Obj.make(TestSchema.Person, { name })));
      const list = db.add(
        Obj.make(TestList, {
          refs: people.map((person) => Ref.make(person)),
          structs: people.map((person) => ({ label: person.name ?? '', person: Ref.make(person) })),
        }),
      );
      return { list, people };
    };

    test('moves a ref', async () => {
      const { list, people } = await setup();
      Obj.update(list, (list) => {
        expect(
          moveItems(list.refs, {
            getId: (ref) => ref.target?.id,
            move: { id: people[0].id, before: people[3].id },
          }),
        ).toBe(true);
      });
      expect(list.refs.map((ref) => ref.target?.name)).toEqual(['b', 'c', 'a', 'd']);
    });

    test('moves a struct that holds a ref', async () => {
      const { list, people } = await setup();
      Obj.update(list, (list) => {
        expect(
          moveItems(list.structs, {
            getId: ({ person }) => person.target?.id,
            move: { id: people[0].id, before: people[3].id },
          }),
        ).toBe(true);
      });
      expect(list.structs.map(({ label, person }) => [label, person.target?.name])).toEqual([
        ['b', 'b'],
        ['c', 'c'],
        ['a', 'a'],
        ['d', 'd'],
      ]);
    });
  });
});
