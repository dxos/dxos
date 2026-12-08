//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

/** Per-message body cap in a transcript, so a long exchange still fits one prompt. */
const MAX_MESSAGE_CHARS = 2_000;

/** Whole-transcript cap; the OLDEST messages are dropped first, since recency carries the state. */
const MAX_TRANSCRIPT_CHARS = 12_000;

/** `Message.properties` is an open record, so its values are narrowed rather than asserted. */
export const stringProperty = (message: Message.Message, key: string): string | undefined => {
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

const entryFor = (message: Message.Message, withSubject: boolean): string => {
  const subject = withSubject ? stringProperty(message, 'subject') : undefined;
  return [
    `FROM: ${senderLabel(message)}`,
    `DATE: ${message.created}`,
    ...(subject ? [`SUBJECT: ${subject}`] : []),
    '',
    messageText(message),
  ].join('\n');
};

/**
 * Messages as a transcript, oldest to newest. Trimmed from the FRONT when it exceeds the budget: the
 * prompts ask where things now stand, so the newest messages are the ones that must survive.
 * `withSubject` labels each entry with its subject, for a transcript that spans several threads.
 */
export const transcriptFor = (
  messages: readonly Message.Message[],
  { withSubject = false }: { readonly withSubject?: boolean } = {},
): string => {
  const entries: string[] = [];
  let budget = MAX_TRANSCRIPT_CHARS;
  for (const message of [...messages].reverse()) {
    const entry = entryFor(message, withSubject);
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
