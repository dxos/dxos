//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Message, Organization, Person } from '@dxos/types';

import { makeDatabaseLookup } from '../types/lookup.ts';
import { extractProperNouns, linkTranscriptMessage, makeExtractionStage } from './extraction.ts';

describe('extraction', () => {
  test('extractProperNouns finds capitalized runs minus stop-words', ({ expect }) => {
    expect(extractProperNouns('We should ship Munich with Anna')).toEqual(['Munich', 'Anna']);
  });

  test('reports unmatched proper nouns as candidates when no db is provided', async ({ expect }) => {
    const stage = makeExtractionStage();
    const block = { _tag: 'transcript' as const, started: 's', text: 'ship Munich on Friday' };
    const write = await EffectEx.runPromise(stage.run({ window: [block] }, { model: stage.model! }));
    const candidates = (write.blockUpdates?.[0].candidates ?? []).map((candidate) => candidate.text);
    expect(candidates).toContain('Munich');
    expect(candidates).toContain('Friday');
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

  test('links an unambiguous match and reports the rest as candidates', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    db.add(Obj.make(Organization.Organization, { name: 'Amco' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const stage = makeExtractionStage();
    const block = { _tag: 'transcript' as const, started: 's', text: 'we met Amco and Globex today' };
    const write = await EffectEx.runPromise(
      stage.run({ window: [block] }, { lookup: makeDatabaseLookup(db), model: stage.model! }),
    );

    const update = write.blockUpdates![0];
    expect(update.references).toHaveLength(1);
    // Matched entity is rewritten as an inline echo link (dx-anchor) in the corrected text.
    expect(update.corrected).toMatch(/\[Amco\]\(echo:\/[^)]+\)/);
    const candidates = (update.candidates ?? []).map((candidate) => candidate.text);
    expect(candidates).toContain('Globex');
    expect(candidates).not.toContain('Amco');
  });

  test('leaves an ambiguous noun (multiple matches) as a candidate rather than linking', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    // Two objects match the same surface noun, so the match is ambiguous.
    db.add(Obj.make(Organization.Organization, { name: 'Acme' }));
    db.add(Obj.make(Organization.Organization, { name: 'Acme' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const stage = makeExtractionStage();
    const block = { _tag: 'transcript' as const, started: 's', text: 'we met Acme today' };
    const write = await EffectEx.runPromise(
      stage.run({ window: [block] }, { lookup: makeDatabaseLookup(db), model: stage.model! }),
    );

    const update = write.blockUpdates?.[0];
    // Ambiguous noun is surfaced as a candidate, not auto-linked.
    expect(update?.references ?? []).toHaveLength(0);
    expect(update?.corrected).toBeUndefined();
    const candidates = (update?.candidates ?? []).map((candidate) => candidate.text);
    expect(candidates).toContain('Acme');
  });

  test('linkTranscriptMessage links a message in place and keeps its identity', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    db.add(Obj.make(Organization.Organization, { name: 'Amco' }));
    await db.flush({ indexes: true, secondaryIndexes: true });

    const message = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: { name: 'Astrid Holm' },
      blocks: [{ _tag: 'transcript', started: 's', text: 'we met Amco and Globex today' }],
    });
    const linked = await linkTranscriptMessage(message, makeDatabaseLookup(db));

    expect(linked.id).toBe(message.id);
    expect(linked.sender.name).toBe('Astrid Holm');
    const [block] = linked.blocks;
    expect(block._tag).toBe('transcript');
    if (block._tag !== 'transcript') {
      return;
    }
    // Renderers read `text`, so the link is written there; references and candidates carry the structure.
    expect(block.text).toMatch(/\[Amco\]\(echo:\/[^)]+\)/);
    expect(block.references).toHaveLength(1);
    expect((block.candidates ?? []).map((candidate) => candidate.text)).toEqual(['Globex']);
  });

  test('linkTranscriptMessage returns the message unchanged when nothing matches', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization] });
    const message = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: {},
      blocks: [{ _tag: 'transcript', started: 's', text: 'nothing to see here' }],
    });
    expect(await linkTranscriptMessage(message, makeDatabaseLookup(db))).toBe(message);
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
    const message = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: {},
      blocks: [{ _tag: 'transcript', started: 's', text: 'Sarah will call Amco' }],
    });
    const [block] = (await linkTranscriptMessage(message, (noun) => people(noun, { types }))).blocks;
    if (block._tag !== 'transcript') {
      throw new Error('expected a transcript block');
    }

    expect(block.text).toBe(`[Sarah](echo:///${sarah.id}) will call Amco`);
    expect((block.candidates ?? []).map((candidate) => candidate.text)).toEqual(['Amco']);
  });
});
