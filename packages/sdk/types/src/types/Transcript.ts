//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { DXN, Annotation as EchoAnnotation, Feed, Obj, Ref, Type } from '@dxos/echo';

import * as Actor from './Actor.ts';

/** Who is speaking, which may be known only as "a different voice". */
export const Speaker = Schema.Struct({
  /** Stable within a transcript: an identity DID, or the label the model gave a voice. */
  id: Schema.String,
  actor: Schema.optional(Actor.Actor),
});

export type Speaker = Schema.Schema.Type<typeof Speaker>;

/** One word; times are milliseconds on the transcript's clock. */
export const Word = Schema.Struct({
  text: Schema.String,
  start: Schema.Number,
  end: Schema.Number,
});

export type Word = Schema.Schema.Type<typeof Word>;

/** What one speaker said in one turn: a partial while it is spoken, the final text once finished. */
export const Utterance = Schema.TaggedStruct('utterance', {
  /** Globally unique, since several devices write one feed; a partial and its final text share it. */
  id: Schema.String,
  /** False while the speaker may still be in this turn. */
  final: Schema.Boolean,
  /** As the model heard it; corrections are annotations. */
  text: Schema.String,
  /** Milliseconds on the transcript's clock. */
  start: Schema.Number,
  /** Milliseconds on the transcript's clock; absent when the source does not say. */
  end: Schema.optional(Schema.Number),
  /** Absent when the source cannot tell speakers apart. */
  speaker: Schema.optional(Speaker),
  /** Live only; not stored. */
  words: Schema.optional(Schema.Array(Word)),
});

// An interface, so types inferred from it elsewhere name it rather than expand into `Person`.
export interface Utterance extends Schema.Schema.Type<typeof Utterance> {}

/**
 * Root transcript object created when the user starts a transcription.
 */
// TODO(dmaretskyi): Convert `queue` to `Ref.Ref(Feed.Feed)` (see plugin-assistant migrations for pattern).
export class Transcript extends Type.makeObject<Transcript>(DXN.make('org.dxos.type.transcript', '0.1.0'))(
  Schema.Struct({
    started: Schema.optional(Schema.String),
    ended: Schema.optional(Schema.String),

    /**
     * Feed containing TranscriptBlock objects.
     */
    feed: Ref.Ref(Feed.Feed),

    /**
     * Cumulative live summary maintained by the summarization stage.
     * Inline string; distinct from `Meeting.summary`, which is a `Text` document.
     */
    summary: Schema.optional(Schema.String),
    summaryUpdatedAt: Schema.optional(Schema.String),

    /**
     * Deictic / anaphoric references the summarization stage resolved (e.g. "I" → the speaker).
     */
    resolvedReferents: Schema.optional(
      Schema.mutable(
        Schema.Array(
          Schema.Struct({
            surface: Schema.String,
            referent: Schema.String,
            ref: Schema.optional(Ref.Ref(Obj.Unknown)),
          }),
        ),
      ),
    ),

    /**
     * The pipeline configuration that drove this transcript (absent → default preset).
     * Typed loosely to avoid a dependency cycle from `@dxos/types` into the pipeline package;
     * consumers resolve it to a `PipelineConfig`.
     */
    pipeline: Schema.optional(Ref.Ref(Obj.Unknown)),
  }).pipe(EchoAnnotation.IconAnnotation.set({ icon: 'ph--subtitles--regular', hue: 'sky' })),
) {}

/**
 * First message in queue.
 * Contains metadata for the recording and transcript.
 */
const TranscriptHeader = Schema.Struct({
  started: Schema.optional(Schema.String),
});

export type TranscriptHeader = Schema.Schema.Type<typeof TranscriptHeader>;

export const make = (feed: Ref.Ref<Feed.Feed>): Transcript => Obj.make(Transcript, { feed });
