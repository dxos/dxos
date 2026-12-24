//
// Copyright 2026 DXOS.org
//

import * as Stream from 'effect/Stream';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Organization, Person, Transcript } from '@dxos/types';

import { TranscriptionPipeline } from './pipeline.ts';
import { captureCommit } from './runtime/index.ts';
import { makeDatabaseLookup } from './types/lookup.ts';
import { TranscriptEvent } from './types/transcript-event.ts';

// Reproduces the Pipeline testbench path: correction + extraction through the runtime, asserting that
// recognized entities are linked in the corrected text (regardless of stage commit ordering).
describe('pipeline integration (correction + extraction)', () => {
  let builder: EchoTestBuilder;
  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });
  afterEach(async () => {
    await builder.close();
  });

  test('links seeded entities in corrected text', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Organization.Organization, Person.Person] });
    const organization = db.add(Obj.make(Organization.Organization, { name: 'DXOS' }));
    const person = db.add(Obj.make(Person.Person, { fullName: 'Sarah Johnson' }));
    // The lookup searches the full-text index, which lags the indexing pass until a flush drains it.
    await db.flush({ indexes: true, secondaryIndexes: true });

    const utterances: Transcript.Utterance[] = [
      { _tag: 'utterance', id: 'u0', final: true, start: 0, text: 'So I caught up with Sarah Johnson this morning' },
      { _tag: 'utterance', id: 'u1', final: true, start: 9_000, text: 'We discussed the DXOS roadmap' },
    ];
    const source = Stream.fromIterable([
      ...utterances.map((utterance) => TranscriptEvent.utterance(utterance)),
      TranscriptEvent.silence(5_000),
    ]);
    const { commit, annotations } = captureCommit();

    await EffectEx.runPromise(
      TranscriptionPipeline.run({
        source,
        lookup: makeDatabaseLookup(db),
        commit,
      }),
    );

    const linked = Transcript.toLines([...utterances, ...annotations]).map((line) =>
      line._tag === 'utterance'
        ? {
            text: line.text,
            names: line.entities.flatMap(({ quote, reference }) => (reference ? [[quote, reference.uri]] : [])),
          }
        : undefined,
    );
    expect(linked).toEqual([
      {
        text: 'So I caught up with Sarah Johnson this morning.',
        names: [['Sarah Johnson', Ref.make(person).uri]],
      },
      { text: 'We discussed the DXOS roadmap.', names: [['DXOS', Ref.make(organization).uri]] },
    ]);
    expect(annotations.filter(({ _tag }) => _tag === 'outline').at(-1)).toMatchObject({ through: 'u1' });
  });
});
