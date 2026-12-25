//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter } from '@dxos/echo';
import { Transcript } from '@dxos/types';

import { TranscriptOperation } from '#types';

import { renderByline, toSentences } from '../util/index.ts';

const handler: Operation.WithHandler<typeof TranscriptOperation.Open> = TranscriptOperation.Open.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ transcript }) {
      const transcriptObj = yield* Database.load(transcript);
      const feed = yield* Database.load(transcriptObj.feed);
      const entries = yield* Feed.query(feed, Filter.type(Transcript.TranscriptEntry)).run;
      const content = toSentences(entries.map(({ content }) => content))
        .flatMap((line) => renderByline([])(line))
        .join('\n\n');
      return { content };
    }),
  ),
);

export default handler;
