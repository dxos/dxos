//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { decodeBase64Url } from '@dxos/pipeline-bank';
import type * as Gmail from '@dxos/plugin-google/Gmail';
import { Message } from '@dxos/types';

/** Foreign-key source Gmail sync keys a synced message by; the CLI keys its messages the same way. */
export const GMAIL_MESSAGE_SOURCE = 'com.google.mail';

const findPart = (parts: readonly Gmail.Part[] | undefined, mimeType: string): string | undefined => {
  for (const part of parts ?? []) {
    if (part.mimeType === mimeType && part.body.data) {
      return part.body.data;
    }
    const nested = findPart(part.parts, mimeType);
    if (nested) {
      return nested;
    }
  }
  return undefined;
};

const header = (message: Gmail.Message, name: string): string | undefined =>
  message.payload.headers.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.value;

/** `Name <email>` into a message sender. */
const senderOf = (from: string): { name?: string; email?: string } => {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(from);
  return match ? { ...(match[1] ? { name: match[1] } : {}), email: match[2] } : { email: from.trim() };
};

/**
 * A Gmail message as the `Message` mail sync would store, so the CLI runs the same pipeline stages a Composer script
 * runs over a synced Mailbox: the HTML and plain bodies as text blocks, the sender, the subject, keyed by the Gmail id.
 */
export const toMessage = (message: Gmail.Message): Message.Message => {
  const single = message.payload.parts?.length ? undefined : message.payload.body?.data;
  const singleType = /text\/html/i.test(header(message, 'Content-Type') ?? '') ? 'text/html' : 'text/plain';
  const bodies: [string, string | undefined][] = [
    ['text/html', findPart(message.payload.parts, 'text/html') ?? (singleType === 'text/html' ? single : undefined)],
    ['text/plain', findPart(message.payload.parts, 'text/plain') ?? (singleType === 'text/plain' ? single : undefined)],
  ];
  return Obj.make(Message.Message, {
    [Obj.Meta]: { keys: [{ source: GMAIL_MESSAGE_SOURCE, id: message.id }] },
    created: new Date(Number(message.internalDate)).toISOString(),
    sender: senderOf(header(message, 'From') ?? ''),
    blocks: bodies.flatMap(([mimeType, data]) =>
      data ? [{ _tag: 'text' as const, text: decodeBase64Url(data), mimeType }] : [],
    ),
    properties: { subject: header(message, 'Subject') ?? '' },
  });
};
