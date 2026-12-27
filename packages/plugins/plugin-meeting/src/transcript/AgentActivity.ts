//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';

import type * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation } from '@dxos/echo';
import { Transcript } from '@dxos/types';

import * as Addressing from '../process/Addressing.ts';

/**
 * How far an item's `created` may precede the moment this device began to watch and still be announced: it is
 * stamped by the host the agent runs on (EDGE), whose clock is not this device's.
 */
export const CLOCK_SKEW_MS = 5_000;

/** The longest description a toast shows; the full reply is in the transcript. */
export const MAX_SUMMARY_LENGTH = 180;

/** A line the meeting's agent wrote through `MeetingOperation.Reply`, as opposed to what a speaker said. */
export type Reply = {
  readonly id: string;
  /** Who wrote it. */
  readonly name?: string;
  /** What it says, as one line of text. */
  readonly text: string;
  readonly created: string;
  /** The transcript line it answers, by id. */
  readonly replyTo?: string;
};

/** The agent's lines among a transcript's entries. */
export const toReplies = (
  transcript: Pick<Transcript.Transcript, 'started'>,
  contents: readonly Transcript.TranscriptEntry['content'][],
): Reply[] =>
  contents.flatMap((content) =>
    content._tag === 'utterance' && content.speaker?.actor?.role === 'assistant'
      ? [
          {
            id: content.id,
            name: content.speaker.actor.name,
            text: content.text.replace(/\s+/g, ' ').trim(),
            created: new Date(Transcript.startedAt(transcript) + content.start).toISOString(),
            replyTo: content.replyTo,
          },
        ]
      : [],
  );

/** `value` cut at a word boundary to at most `max` characters, with an ellipsis when it was cut. */
export const summarize = (value: string, max = MAX_SUMMARY_LENGTH): string => {
  if (value.length <= max) {
    return value;
  }
  const head = value.slice(0, max - 1);
  const boundary = head.lastIndexOf(' ');
  // A single long word has no boundary worth cutting at.
  return `${(boundary > max / 2 ? head.slice(0, boundary) : head).replace(/[\s.,;:!?-]+$/, '')}…`;
};

export type SelectOptions = {
  /** When this device began to watch the feed, in epoch milliseconds. */
  readonly since: number;
  /** The ids of the items already announced. */
  readonly seen: ReadonlySet<string>;
};

/** A feed's first snapshot holds its whole history, so age, not arrival, is what makes an item new. */
const isNew = (item: { readonly id: string; readonly created: string }, { since, seen }: SelectOptions): boolean => {
  const created = Date.parse(item.created);
  return !seen.has(item.id) && !Number.isNaN(created) && created >= since - CLOCK_SKEW_MS;
};

const oldestFirst = (first: { readonly created: string }, second: { readonly created: string }) =>
  first.created.localeCompare(second.created);

/** The agent's replies to announce: those written since the watch began and not announced yet, oldest first. */
export const selectReplies = (replies: readonly Reply[], options: SelectOptions): readonly Reply[] =>
  replies.filter((reply) => reply.text.length > 0 && isNew(reply, options)).toSorted(oldestFirst);

/**
 * Whether the event is a turn the participant process handed to the meeting's agent session: the prompt the session
 * queues in its feed when it takes the hand-off, which carries where in the meeting it came from. A prompt someone
 * typed into the session's chat carries no such source.
 */
export const isHandOff = (event: Trajectory.Event): boolean =>
  event.payload._tag === 'message' &&
  event.sender.role === 'user' &&
  Option.isSome(Annotation.getDictionary(event.payload.properties ?? {}, Addressing.PromptSourceAnnotation));

/**
 * The events of a meeting's agent session feed to announce as the agent starting to work: the hand-offs queued since
 * the watch began and not announced yet, oldest first.
 */
export const selectHandOffs = (
  events: readonly Trajectory.Event[],
  options: SelectOptions,
): readonly Trajectory.Event[] =>
  events.filter((event) => isHandOff(event) && isNew(event, options)).toSorted(oldestFirst);
