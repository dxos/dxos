//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Organization, Person, type Transcript } from '@dxos/types';

import { makeDatabaseLookup } from '../types/lookup.ts';
import { DEFAULT_STAGE_MODEL } from '../types/pipeline-config.ts';
import { annotateUtterance, extractProperNouns, linkEntities, makeExtractionStage } from './extraction.ts';

const line = (id: string, text: string): Transcript.Line => ({
  _tag: 'utterance',
  id,
  final: true,
  text,
  start: 0,
  entities: [],
});

describe('extraction', () => {
  test('extractProperNouns finds capitalized runs minus stop-words', ({ expect }) => {
    expect(extractProperNouns('We should ship Munich with Anna')).toEqual(['Munich', 'Anna']);
  });

  test('annotates every place a name is said, unlinked without a lookup', async ({ expect }) => {
    const annotations = await annotateUtterance({ id: 'u1', text: 'Munich on Friday, so Munich it is' });
    expect(annotations).toEqual([
      { _tag: 'entity', utterance: 'u1', start: 0, end: 6, quote: 'Munich', kind: 'proper-noun' },
      { _tag: 'entity', utterance: 'u1', start: 10, end: 16, quote: 'Friday', kind: 'proper-noun' },
      { _tag: 'entity', utterance: 'u1', start: 21, end: 27, quote: 'Munich', kind: 'proper-noun' },
    ]);
  });

  test('a name inside a longer one is not annotated twice', async ({ expect }) => {
    const annotations = await annotateUtterance({ id: 'u1', text: 'Anna Smith met Anna' });
    expect(annotations.map(({ quote, start }) => [quote, start])).toEqual([
      ['Anna Smith', 0],
      ['Anna', 15],
    ]);
  });

  test('the stage leaves lines that are annotated already', async ({ expect }) => {
    const stage = makeExtractionStage();
    const [entity] = await annotateUtterance({ id: 'u1', text: 'ship Munich' });
    const annotations = await EffectEx.runPromise(
      stage.run(
        { window: [{ ...line('u1', 'ship Munich'), entities: [entity] }, line('u2', 'ask Anna')] },
        { model: DEFAULT_STAGE_MODEL },
      ),
    );
    expect(annotations).toMatchObject([{ utterance: 'u2', quote: 'Anna' }]);
  });
});

describe('extraction (with full-text index)', () => {
  let builder: EchoTestBuilder;
  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });
  afterEach(async () => {
    await builder.close();
  });

  test('links a clear match and leaves the rest unlinked', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    const amco = db.add(Obj.make(Organization.Organization, { name: 'Amco' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const annotations = await annotateUtterance(
      { id: 'u1', text: 'we met Amco and Globex today' },
      makeDatabaseLookup(db),
    );
    expect(annotations.map(({ quote, reference }) => [quote, reference?.uri])).toEqual([
      ['Amco', Ref.make(amco).uri],
      ['Globex', undefined],
    ]);
  });

  test('a name that fits two objects is not linked to either', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    db.add(Obj.make(Organization.Organization, { name: 'Acme' }));
    db.add(Obj.make(Organization.Organization, { name: 'Acme' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const annotations = await annotateUtterance({ id: 'u1', text: 'we met Acme today' }, makeDatabaseLookup(db));
    expect(annotations).toHaveLength(1);
    expect(annotations[0].reference).toBeUndefined();
  });

  test('a first name links to the one person whose full name contains it, and a type filter excludes others', async ({
    expect,
  }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization, Person.Person] });
    const sarah = db.add(Obj.make(Person.Person, { fullName: 'Sarah Johnson' }));
    db.add(Obj.make(Organization.Organization, { name: 'Amco' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const people = makeDatabaseLookup(db);
    const types = [Type.getTypename(Person.Person) ?? ''];
    const annotations = await annotateUtterance({ id: 'u1', text: 'Sarah will call Amco' }, (noun) =>
      people(noun, { types }),
    );
    expect(annotations.map(({ quote, reference }) => [quote, reference?.uri])).toEqual([
      ['Sarah', Ref.make(sarah).uri],
      ['Amco', undefined],
    ]);
  });

  test('text for a document gets its links inline', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    const amco = db.add(Obj.make(Organization.Organization, { name: 'Amco' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const linked = await linkEntities('we met Amco and Globex today', makeDatabaseLookup(db));
    expect(linked).toBe(`we met [Amco](echo:///${amco.id}) and Globex today`);
  });
});
