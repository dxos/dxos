//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

import { stringProperty, transcriptFor } from './transcript.ts';

const SUMMARY_INSTRUCTIONS = [
  'Summarize this email conversation in one or two plain sentences for someone triaging their inbox:',
  'where the exchange stands now, and any action or deadline it leaves open. Cover the whole thread',
  'rather than only its latest message, and prefer the most recent state when messages disagree. No',
  'preamble, no greeting, no heading, no bullet points — just the summary.',
].join('\n');

/** The prompt that summarizes one conversation: the instructions, its subject and its transcript. */
export const threadSummaryPrompt = (thread: readonly Message.Message[]): string => {
  const subject = thread.map((message) => stringProperty(message, 'subject')).find(Boolean) ?? '(none)';
  return `${SUMMARY_INSTRUCTIONS}\n\nSUBJECT: ${subject}\nMESSAGES: ${thread.length}\n\n${transcriptFor(thread)}`;
};

/**
 * The conversations in a list of messages, oldest message first within each.
 *
 * Threads are the unit of a summary: summarizing each message alone re-answers the same question once
 * per reply and never states where the exchange stands. A message with no `threadId` is its own
 * conversation (the feed's `null` group is not one thread).
 */
export const groupThreads = (messages: readonly Message.Message[]): Message.Message[][] => {
  const byThread = new Map<string, Message.Message[]>();
  for (const message of messages) {
    const key = message.threadId ?? `message:${message.id}`;
    const thread = byThread.get(key);
    if (thread) {
      thread.push(message);
    } else {
      byThread.set(key, [message]);
    }
  }
  for (const thread of byThread.values()) {
    thread.sort((left, right) => Date.parse(left.created) - Date.parse(right.created));
  }
  return [...byThread.values()];
};

/** The message a thread's summary is filed under: its newest, so a later reply invalidates it. */
export const threadSubject = (thread: readonly Message.Message[]): Message.Message => thread[thread.length - 1];
