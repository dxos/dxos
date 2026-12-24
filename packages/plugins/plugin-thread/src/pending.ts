//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';

import { Obj } from '@dxos/echo';
import { Message } from '@dxos/types';

/** Shown in the chat from the moment the assistant is asked until its reply takes this place. */
export const PENDING_TEXT = 'Working on it…';

/** Takes the place of the pending message when the turn fails, says nothing or never ends. */
export const FAILED_TEXT = 'Sorry, I couldn’t respond.';

/** How long a pending message has for its turn to come and to end; an older one was cut short. */
export const TURN_TIMEOUT = Duration.minutes(3);

/** Left to a reply that is still on its way from another device, or whose clock is behind. */
const GRACE = Duration.seconds(30);

/** The message that stands for a reply until {@link settle} puts the reply in its place. */
export const makePending = (sender: Pick<Message.Message['sender'], 'name' | 'identityDid'>): Message.Message =>
  Message.make({
    sender: { ...sender, role: 'assistant' },
    blocks: [{ _tag: 'text', text: PENDING_TEXT, pending: true }],
  });

/** By its mark rather than its text, which a reply may repeat. */
export const isPending = (message: Message.Message): boolean =>
  message.sender.role === 'assistant' && message.blocks.some((block) => block._tag === 'text' && block.pending);

/** Puts the reply in the place of a pending message; none means that the turn failed. */
export const settle = (message: Message.Message, reply: string | undefined): void => {
  Obj.update(message, (message) => {
    message.blocks = [{ _tag: 'text', text: reply ?? FAILED_TEXT }];
  });
};

/** Whether a message stands for a reply rather than being one. */
export const isPlaceholder = (message: Message.Message): boolean =>
  isPending(message) || (message.sender.role === 'assistant' && Message.extractText(message) === FAILED_TEXT);

/**
 * Marks the pending messages whose turn was cut short (its app closed) as failed. Returns the milliseconds until the
 * next one is due, or undefined when none is left.
 */
export const settlePending = (messages: readonly Message.Message[], now = Date.now()): number | undefined => {
  let next: number | undefined;
  for (const message of messages.filter(isPending)) {
    const remaining = Date.parse(message.created) + Duration.toMillis(TURN_TIMEOUT) + Duration.toMillis(GRACE) - now;
    if (remaining <= 0) {
      settle(message, undefined);
    } else {
      next = Math.min(next ?? remaining, remaining);
    }
  }
  return next;
};
