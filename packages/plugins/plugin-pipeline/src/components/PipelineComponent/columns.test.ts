//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Filter, JsonSchema, Obj, Query, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { ViewModel } from '@dxos/schema';
import { Person, Pipeline } from '@dxos/types';

import { canHoldColumn, removeColumn } from './columns.ts';

describe('pipeline columns', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const makePipeline = (names: string[]) =>
    Pipeline.make({
      columns: names.map((name) => ({
        name,
        view: Ref.make(
          ViewModel.make({
            query: Query.select(Filter.type(Person.Person)),
            jsonSchema: JsonSchema.toJsonSchema(Person.Person),
          }),
        ),
        order: [],
      })),
    });

  const createDatabase = () => builder.createDatabase({ types: [Pipeline.Pipeline, Person.Person] });

  test('holds its own columns and those of its space', async ({ expect }) => {
    const [{ db }, { db: otherDb }] = [await createDatabase(), await createDatabase()];
    const pipeline = db.add(makePipeline(['a']));
    const neighbour = db.add(makePipeline(['b']));
    const foreign = otherDb.add(makePipeline(['c']));

    expect(canHoldColumn(pipeline, pipeline.columns[0])).toBe(true);
    expect(canHoldColumn(pipeline, neighbour.columns[0])).toBe(true);
    expect(canHoldColumn(pipeline, foreign.columns[0])).toBe(false);
  });

  test('removes a column after the list was reordered, and nothing once it has left', async ({ expect }) => {
    const { db } = await createDatabase();
    const pipeline = db.add(makePipeline(['a', 'b', 'c']));
    const names = () => pipeline.columns.map(({ name }) => name).join('');
    const { uri } = pipeline.columns[0].view;

    Obj.update(pipeline, (pipeline) => {
      const [first] = pipeline.columns.splice(0, 1);
      pipeline.columns.push(first);
    });
    expect(names()).toBe('bca');

    const remove = () => {
      let removed = false;
      Obj.update(pipeline, (pipeline) => {
        removed = removeColumn(pipeline.columns, uri);
      });
      return removed;
    };
    expect(remove()).toBe(true);
    expect(names()).toBe('bc');
    expect(remove()).toBe(false);
    expect(names()).toBe('bc');
  });
});
