//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Collection, Obj, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';
import { nudgeMove, resolveMove } from '@dxos/react-ui-dnd';
import { isNonNullable } from '@dxos/util';

import { getSectionId, moveSection } from './sections.ts';

describe('sections', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  /** A collection of `a`, a ref that never loads, `b` and `c`. */
  const setup = async () => {
    const { db } = await builder.createDatabase({ types: [Collection.Collection, TestSchema.Person] });
    const [a, b, c] = ['a', 'b', 'c'].map((name) => db.add(Obj.make(TestSchema.Person, { name })));
    const missing = Ref.fromURI(Ref.make(Obj.make(TestSchema.Person, { name: 'missing' })).uri);
    const collection = db.add(Collection.make({ objects: [Ref.make(a), missing, Ref.make(b), Ref.make(c)] }));

    /** The sections shown, which leave out the ref that has not loaded. */
    const ids = () => collection.objects.map(getSectionId).filter(isNonNullable);
    const names = () =>
      collection.objects.map(({ target }) => (Obj.instanceOf(TestSchema.Person, target) ? target.name : undefined));
    return { collection, a: Obj.getURI(a), b: Obj.getURI(b), c: Obj.getURI(c), ids, names };
  };

  test('a ref that has not loaded has no id', async ({ expect }) => {
    const { collection, a, b, c } = await setup();
    expect(collection.objects.map(getSectionId)).toEqual([a, undefined, b, c]);
  });

  test('a drop lands in the gap shown, whatever has not loaded', async ({ expect }) => {
    const { collection, c, ids, names } = await setup();
    const move = resolveMove({
      ids: ids(),
      id: c,
      // Between `a` and `b` as shown.
      target: { type: 'placeholder', containerId: 'stack', location: 1.5 },
    });
    expect(move && moveSection(collection, move)).toBe(true);
    expect(names()).toEqual(['a', undefined, 'c', 'b']);
  });

  test('move down goes past the next section shown, not past the one that has not loaded', async ({ expect }) => {
    const { collection, a, ids, names } = await setup();
    const move = nudgeMove({ ids: ids(), id: a, direction: 'down' });
    expect(move && moveSection(collection, move)).toBe(true);
    expect(names()).toEqual([undefined, 'b', 'a', 'c']);
  });

  test('refuses a move next to a section that was removed', async ({ expect }) => {
    const { collection, a, c, names } = await setup();
    Obj.update(collection, (collection) => {
      collection.objects.splice(3, 1);
    });
    expect(moveSection(collection, { id: a, before: c })).toBe(false);
    expect(names()).toEqual(['a', undefined, 'b']);
  });
});
