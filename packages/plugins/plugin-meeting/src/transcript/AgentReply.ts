//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { type Message } from '@dxos/types';

/**
 * How far a reply's `created` may precede the moment this device began to watch and still be announced: the reply is
 * stamped by the host its agent runs on (EDGE), whose clock is not this device's.
 */
export const CLOCK_SKEW_MS = 5_000;

/** The longest description a toast shows; the full reply is in the transcript. */
export const MAX_SUMMARY_LENGTH = 180;

/** Whether the meeting's agent wrote the line through `MeetingOperation.Reply`, as opposed to a speaker's line. */
export const isAgentReply = (message: Message.Message): boolean => message.properties?.meeting?.agent === true;

/** The reply as one line of text. */
export const text = (message: Message.Message): string =>
  message.blocks
    .flatMap((block) => (block._tag === 'transcript' || block._tag === 'text' ? [block.text] : []))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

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
  /** The ids of the replies already announced. */
  readonly seen: ReadonlySet<string>;
};

/**
 * The lines of a transcript feed to announce: the agent's replies written since the watch began and not announced yet,
 * oldest first. A feed's first snapshot holds the meeting's whole history, so age, not arrival, is what makes a reply new.
 */
export const select = (
  messages: readonly Message.Message[],
  { since, seen }: SelectOptions,
): readonly Message.Message[] =>
  messages
    .filter((message) => isAgentReply(message) && !seen.has(message.id) && text(message).length > 0)
    .filter((message) => {
      const created = Date.parse(message.created);
      return !Number.isNaN(created) && created >= since - CLOCK_SKEW_MS;
    })
    .toSorted((first, second) => first.created.localeCompare(second.created));
