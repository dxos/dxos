//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

const SUMMARY_INSTRUCTIONS = [
  'Summarize this email conversation in one or two plain sentences for someone triaging their inbox:',
  'where the exchange stands now, and any action or deadline it leaves open. Cover the whole thread',
  'rather than only its latest message, and prefer the most recent state when messages disagree. No',
  'preamble, no greeting, no heading, no bullet points — just the summary.',
].join('\n');

/** Per-message body cap in a thread transcript, so a long exchange still fits one prompt. */
const MAX_MESSAGE_CHARS = 2_000;

/** Whole-transcript cap; the OLDEST messages are dropped first, since recency carries the state. */
const MAX_TRANSCRIPT_CHARS = 12_000;

/** `Message.properties` is an open record, so its values are narrowed rather than asserted. */
const stringProperty = (message: Message.Message, key: string): string | undefined => {
  const value = message.properties?.[key];
  return typeof value === 'string' ? value : undefined;
};

/** The body text handed to the model; snippets are short, so the text blocks are preferred. */
const messageText = (message: Message.Message): string => {
  const body = message.blocks
    .filter((block) => block._tag === 'text')
    .map((block) => block.text)
    .join('\n\n');
  const text = body.length > 0 ? body : (stringProperty(message, 'snippet') ?? '');
  return text.slice(0, MAX_MESSAGE_CHARS);
};

const senderLabel = (message: Message.Message): string =>
  message.sender?.name
    ? `${message.sender.name} <${message.sender.email ?? ''}>`
    : (message.sender?.email ?? 'unknown');

/**
 * The conversation as a transcript, oldest to newest. Trimmed from the FRONT when it exceeds the
 * budget: a summary is about where the exchange now stands, so the newest messages are the ones that
 * must survive.
 */
const transcriptFor = (thread: readonly Message.Message[]): string => {
  const entries: string[] = [];
  let budget = MAX_TRANSCRIPT_CHARS;
  for (const message of [...thread].reverse()) {
    const entry = `FROM: ${senderLabel(message)}\nDATE: ${message.created}\n\n${messageText(message)}`;
    if (entry.length > budget) {
      // The newest message alone can exceed the budget (a long body, a long sender list): keep its
      // head rather than dropping it, so the transcript still honours the cap.
      if (entries.length === 0) {
        entries.unshift(entry.slice(0, budget));
      }
      break;
    }
    entries.unshift(entry);
    budget -= entry.length;
  }
  return entries.join('\n\n---\n\n');
};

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
