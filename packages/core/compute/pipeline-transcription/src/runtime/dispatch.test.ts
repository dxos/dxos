//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, Feed, Filter } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Transcript } from '@dxos/types';

import { makeEchoCommit } from './dispatch.ts';

describe('makeEchoCommit', () => {
  let builder: EchoTestBuilder;
  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });
  afterEach(async () => {
    await builder.close();
  });

  test('appends annotations to the feed, after what was said', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Transcript.TranscriptEntry, Feed.Feed] });
    const feed = db.add(Feed.make());
    const utterance = { _tag: 'utterance', id: 'u1', final: true, text: 'hi there', start: 0 } as const;
    await EffectEx.runPromise(
      Feed.append(feed, [Transcript.makeEntry(utterance)]).pipe(Effect.provide(Database.layer(db))),
    );

    await EffectEx.runPromise(makeEchoCommit(db, feed)([{ _tag: 'correction', utterance: 'u1', text: 'Hi there.' }]));

    const entries = await EffectEx.runPromise(
      Feed.query(feed, Filter.type(Transcript.TranscriptEntry)).run.pipe(Effect.provide(Database.layer(db))),
    );
    expect(entries[0].content).toEqual(utterance);
    expect(Transcript.toLines(entries.map(({ content }) => content))).toMatchObject([{ id: 'u1', text: 'Hi there.' }]);
  });
});
