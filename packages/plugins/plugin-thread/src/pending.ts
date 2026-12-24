//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';

import { Message } from '@dxos/types';

/** Shown in the chat from the moment the assistant is asked until its reply takes this place. */
export const PENDING_TEXT = 'Working on it…';

/** Takes the place of the pending message when the turn fails, says nothing or never ends. */
export const FAILED_TEXT = 'Sorry, I couldn’t respond.';

/** How long a pending message has for its turn to come and to end; an older one was cut short. */
export const TURN_TIMEOUT = Duration.minutes(3);

/** Left to a reply that is still on its way from another device, or whose clock is behind. */
const GRACE = Duration.seconds(30);

export const isPending = (message: Message.Message): boolean =>
  message.sender.role === 'assistant' && Message.extractText(message) === PENDING_TEXT;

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
      Message.setText(message, FAILED_TEXT);
    } else {
      next = Math.min(next ?? remaining, remaining);
    }
  }
  return next;
};
