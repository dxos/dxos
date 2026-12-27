//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Feed } from '@dxos/echo';
import { Transcript } from '@dxos/types';

import { type CommitFn } from './PipelineRuntime.ts';

/**
 * In-memory commit sink: records every annotation for assertions and testbench rendering.
 */
export type CaptureCommit = {
  readonly commit: CommitFn;
  readonly annotations: Transcript.Annotation[];
};

export const captureCommit = (): CaptureCommit => {
  const annotations: Transcript.Annotation[] = [];
  const commit: CommitFn = (added) =>
    Effect.sync(() => {
      annotations.push(...added);
    });
  return { commit, annotations };
};

/** ECHO commit: appends a stage's annotations to a transcript's feed. */
export const makeEchoCommit =
  (db: Database.Database, feed: Feed.Feed): CommitFn =>
  (annotations) =>
    Feed.append(feed, annotations.map(Transcript.makeEntry)).pipe(Effect.provide(Database.layer(db)), Effect.orDie);
