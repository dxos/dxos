//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Filter, JsonSchema, Obj, Query, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { ViewModel } from '@dxos/schema';
import { Person, Pipeline } from '@dxos/types';

import { canHoldColumn, deleteColumn } from './columns.ts';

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

  const names = ({ columns }: Pipeline.Pipeline) => columns.map(({ name }) => name).join('');

  test('deletes the column at once, and then its view', async ({ expect }) => {
    const { db } = await createDatabase();
    const pipeline = db.add(makePipeline(['a', 'b', 'c']));
    const view = await pipeline.columns[1].view.load();

    const deleted = deleteColumn(pipeline, pipeline.columns[1]);
    expect(names(pipeline)).toBe('ac');
    await deleted;
    expect(names(pipeline)).toBe('ac');
    expect(Obj.isDeleted(view)).toBe(true);
  });

  test('keeps the view of a column that has left', async ({ expect }) => {
    const { db } = await createDatabase();
    const pipeline = db.add(makePipeline(['a', 'b']));
    const column = { ...pipeline.columns[0] };
    const view = await column.view.load();
    Obj.update(pipeline, (pipeline) => {
      pipeline.columns.splice(0, 1);
    });

    await deleteColumn(pipeline, column);
    expect(names(pipeline)).toBe('b');
    expect(Obj.isDeleted(view)).toBe(false);
  });

  test('keeps a column that comes back while its view is being deleted', async ({ expect }) => {
    const { db } = await createDatabase();
    const pipeline = db.add(makePipeline(['a', 'b']));
    const column = { ...pipeline.columns[0] };
    const view = await column.view.load();

    const deleted = deleteColumn(pipeline, column);
    Obj.update(pipeline, (pipeline) => {
      const index = pipeline.columns.findIndex(({ view }) => view.uri === column.view.uri);
      if (index !== -1) {
        pipeline.columns.splice(index, 1);
      }
      pipeline.columns.push({ name: 'a', view: Ref.make(view), order: [] });
    });
    await deleted;
    expect(names(pipeline)).toBe('ba');
    expect(Obj.isDeleted(view)).toBe(false);
  });

  // A peer can receive a dragged column's arrival before its removal, since each pipeline is a separate document.
  test('keeps the view while another pipeline shows it', async ({ expect }) => {
    const { db } = await createDatabase();
    const pipeline = db.add(makePipeline(['a']));
    const other = db.add(makePipeline(['b']));
    const view = await pipeline.columns[0].view.load();
    Obj.update(other, (other) => {
      other.columns.push({ name: 'a', view: Ref.make(view), order: [] });
    });

    await deleteColumn(pipeline, { ...pipeline.columns[0] });
    expect(names(pipeline)).toBe('');
    expect(names(other)).toBe('ba');
    expect(Obj.isDeleted(view)).toBe(false);

    await deleteColumn(other, { ...other.columns[1] });
    expect(names(other)).toBe('b');
    expect(Obj.isDeleted(view)).toBe(true);
  });
});
