//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { addressFromA1Notation } from '@dxos/compute-hyperformula';
import { Database, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import { Sheet, SheetUtil } from '#types';

import setValues from './set-values.ts';

describe('SetValues', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('grows the sheet to hold cells past its last row and column', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Sheet.Sheet]);
    const sheet = db.add(Sheet.make({ name: 'Counts', rows: 5, columns: 2 }));

    await setValues
      .handler({ sheet: Ref.make(sheet), cells: { A1: 'Email', D8: 3 } })
      .pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);

    expect(sheet.rows).toHaveLength(8);
    expect(sheet.columns).toHaveLength(4);
    const index = SheetUtil.addressToIndex(sheet, addressFromA1Notation('D8'));
    expect(sheet.cells[index]?.value).toBe(3);
    expect(SheetUtil.addressFromIndex(sheet, index)).toEqual({ col: 3, row: 7 });
  });

  test('refuses a cell past the largest sheet and writes nothing', async ({ expect }) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Sheet.Sheet]);
    const sheet = db.add(Sheet.make({ name: 'Counts', rows: 5, columns: 2 }));

    await expect(
      setValues
        .handler({ sheet: Ref.make(sheet), cells: { A1: 'Email', [`A${SheetUtil.MAX_ROWS + 1}`]: 1 } })
        .pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors),
    ).rejects.toThrow(`at most ${SheetUtil.MAX_ROWS} rows`);
    expect(sheet.rows).toHaveLength(5);
    expect(Object.keys(sheet.cells)).toHaveLength(0);
  });
});
