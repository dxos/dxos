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
  /** The utterance this one answers, by id. */
  replyTo: Schema.optional(Schema.String),
  /** Live only; not stored. */
  words: Schema.optional(Schema.Array(Word)),
});

// An interface, so types inferred from it elsewhere name it rather than expand into `Person`.
export interface Utterance extends Schema.Schema.Type<typeof Utterance> {}

/** A time in which nothing was transcribed, so speech may be missing. */
export const Gap = Schema.TaggedStruct('gap', {
  /** Globally unique. */
  id: Schema.String,
  /** Milliseconds on the transcript's clock. */
  start: Schema.Number,
  /** Milliseconds on the transcript's clock. */
  end: Schema.Number,
});

export interface Gap extends Schema.Schema.Type<typeof Gap> {}

/** A name in what was said, and the object it means when that is known. */
export const EntityAnnotation = Schema.TaggedStruct('entity', {
  /** The utterance, by id. */
  utterance: Schema.String,
  /** Character offset into the text shown when this was written: the latest correction, else `text`. */
  start: Schema.Number,
  /** Exclusive. */
  end: Schema.Number,
  /** The text at that place, so a reader can tell that the text has changed since. */
  quote: Schema.String,
  kind: Schema.Literals(['noun', 'proper-noun']),
  reference: Schema.optional(Ref.Ref(Obj.Unknown)),
});

export interface EntityAnnotation extends Schema.Schema.Type<typeof EntityAnnotation> {}

/** Punctuation and words repaired; shown instead of the utterance's `text`. */
export const CorrectionAnnotation = Schema.TaggedStruct('correction', {
  utterance: Schema.String,
  text: Schema.String,
});

export interface CorrectionAnnotation extends Schema.Schema.Type<typeof CorrectionAnnotation> {}

export const TranslationAnnotation = Schema.TaggedStruct('translation', {
  utterance: Schema.String,
  language: Schema.String,
  text: Schema.String,
});

export interface TranslationAnnotation extends Schema.Schema.Type<typeof TranslationAnnotation> {}

/** Names a voice in every utterance it spoke. */
export const SpeakerAnnotation = Schema.TaggedStruct('speaker', {
  /** The `Speaker.id`. */
  speaker: Schema.String,
  actor: Actor.Actor,
});

export interface SpeakerAnnotation extends Schema.Schema.Type<typeof SpeakerAnnotation> {}

/** A summary of everything up to an utterance. */
export const OutlineAnnotation = Schema.TaggedStruct('outline', {
  /** The last utterance it covers, by id. */
  through: Schema.String,
  text: Schema.String,
  /** The document it is a snapshot of, since a transcript may keep more than one. */
  document: Schema.optional(Ref.Ref(Obj.Unknown)),
});

export interface OutlineAnnotation extends Schema.Schema.Type<typeof OutlineAnnotation> {}

/** Who or what a word such as "I" or "there" means. */
export const ReferentAnnotation = Schema.TaggedStruct('referent', {
  utterance: Schema.String,
  quote: Schema.String,
  referent: Schema.String,
  reference: Schema.optional(Ref.Ref(Obj.Unknown)),
});

export interface ReferentAnnotation extends Schema.Schema.Type<typeof ReferentAnnotation> {}

/**
 * Something learned about a transcript after it was written. It never changes an utterance; a later annotation of the
 * same kind and target replaces an earlier one.
 */
export const Annotation = Schema.Union([
  EntityAnnotation,
  CorrectionAnnotation,
  TranslationAnnotation,
  SpeakerAnnotation,
  OutlineAnnotation,
  ReferentAnnotation,
]);

export type Annotation = Schema.Schema.Type<typeof Annotation>;

/** One object of a transcript's feed, which is only ever appended to. */
export class TranscriptEntry extends Type.makeObject<TranscriptEntry>(
  DXN.make('org.dxos.type.transcriptEntry', '0.1.0'),
)(
  Schema.Struct({
    /** An utterance here is always final. */
    // Flat, since ECHO picks the member of a union only among its direct ones.
    content: Schema.Union([Utterance, Gap, ...Annotation.members]),
  }),
) {}

export const makeEntry = (content: TranscriptEntry['content']): TranscriptEntry =>
  Obj.make(TranscriptEntry, { content });

/** Root transcript object created when the user starts a transcription. */
export class Transcript extends Type.makeObject<Transcript>(DXN.make('org.dxos.type.transcript', '0.1.0'))(
  Schema.Struct({
    /** ISO-8601; zero on the transcript's clock. */
    started: Schema.optional(Schema.String),
    ended: Schema.optional(Schema.String),

    /** Holds {@link TranscriptEntry} objects, in the order they were written. */
    feed: Ref.Ref(Feed.Feed),

    /**
     * The pipeline configuration that drove this transcript (absent → default preset).
     * Typed loosely to avoid a dependency cycle from `@dxos/types` into the pipeline package;
     * consumers resolve it to a `PipelineConfig`.
     */
    pipeline: Schema.optional(Ref.Ref(Obj.Unknown)),
  }).pipe(EchoAnnotation.IconAnnotation.set({ icon: 'ph--subtitles--regular', hue: 'sky' })),
) {}

export const make = (
  feed: Ref.Ref<Feed.Feed>,
  { started = new Date().toISOString() }: { readonly started?: string } = {},
): Transcript => Obj.make(Transcript, { started, feed });

/**
 * Zero on the transcript's clock, in epoch milliseconds. A transcript with no `started` counts from the epoch itself,
 * so that every writer of its feed agrees without having to set one.
 */
export const startedAt = ({ started }: Pick<Transcript, 'started'>): number => (started ? Date.parse(started) : 0);

/** The entry for an utterance whose own clock began at `zero` (epoch milliseconds), moved onto the transcript's clock. */
export const makeUtteranceEntry = (
  transcript: Pick<Transcript, 'started'>,
  { words: _words, start, end, ...utterance }: Utterance,
  zero: number,
): TranscriptEntry => {
  const offset = zero - startedAt(transcript);
  return makeEntry({ ...utterance, start: start + offset, ...(end !== undefined && { end: end + offset }) });
};

/** An utterance as it is shown: its latest correction as `text`, its speaker's name, and the names in it. */
export type Line = Utterance & { readonly entities: readonly EntityAnnotation[] };

/**
 * What a transcript shows, in the order it was written: each utterance with what its annotations say about it, and the
 * gaps. An entity whose quote is no longer at its place is left out.
 */
export const toLines = (contents: readonly TranscriptEntry['content'][]): (Line | Gap)[] => {
  const corrections = new Map<string, string>();
  const actors = new Map<string, Actor.Actor>();
  const entities = new Map<string, Map<string, EntityAnnotation>>();
  for (const content of contents) {
    switch (content._tag) {
      case 'correction':
        corrections.set(content.utterance, content.text);
        break;
      case 'speaker':
        actors.set(content.speaker, content.actor);
        break;
      case 'entity': {
        const spans = entities.get(content.utterance) ?? new Map<string, EntityAnnotation>();
        spans.set(`${content.start}:${content.end}`, content);
        entities.set(content.utterance, spans);
        break;
      }
    }
  }

  return contents.flatMap((content): (Line | Gap)[] => {
    if (content._tag === 'gap') {
      return [content];
    }
    if (content._tag !== 'utterance') {
      return [];
    }
    const text = corrections.get(content.id) ?? content.text;
    const { speaker } = content;
    const actor = speaker && actors.get(speaker.id);
    return [
      {
        ...content,
        text,
        ...(speaker && actor && { speaker: { ...speaker, actor } }),
        entities: [...(entities.get(content.id)?.values() ?? [])].filter(
          ({ start, end, quote }) => text.slice(start, end) === quote,
        ),
      },
    ];
  });
};
