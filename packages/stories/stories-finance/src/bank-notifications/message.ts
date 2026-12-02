//
// Copyright 2026 DXOS.org
//

import type * as Gmail from '@dxos/plugin-google/Gmail';

/** The parts of a Gmail message the classifier and parsers read. */
export type MailText = {
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  /** The body as plain text: the `text/plain` part, else the `text/html` part with its markup removed. */
  readonly text: string;
  /** When Gmail received the message. */
  readonly received: Date;
};

/** Decodes Gmail's base64url body data as UTF-8 with web APIs only, so the pipeline also runs in a browser. */
export const decodeBase64Url = (data: string): string => {
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/** Encodes UTF-8 text as Gmail's base64url body data. */
export const encodeBase64Url = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  euro: '€',
  pound: '£',
  middot: '·',
  eacute: 'é',
  egrave: 'è',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  szlig: 'ß',
};

/**
 * Reduces an HTML body to text a line-oriented parser can read: each table row becomes a line with its cells joined by
 * `: `, block elements end lines, and entities are decoded.
 */
export const htmlToText = (html: string): string =>
  html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ': ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&([a-z]+);/gi, (entity, name: string) => ENTITIES[name] ?? entity)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');

const findPart = (parts: readonly Gmail.Part[] | undefined, mimeType: string): Gmail.Part | undefined => {
  for (const part of parts ?? []) {
    if (part.mimeType === mimeType && part.body.data) {
      return part;
    }
    const nested = findPart(part.parts, mimeType);
    if (nested) {
      return nested;
    }
  }
  return undefined;
};

const header = (message: Gmail.Message, name: string): string =>
  message.payload.headers.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.value ?? '';

/** Reads the sender, subject and text body of a Gmail message; `undefined` when it has no text body. */
export const toMailText = (message: Gmail.Message): MailText | undefined => {
  const plain = findPart(message.payload.parts, 'text/plain')?.body.data;
  const html = findPart(message.payload.parts, 'text/html')?.body.data;
  const single = message.payload.parts?.length ? undefined : message.payload.body?.data;
  const isHtml = /text\/html/i.test(header(message, 'Content-Type'));
  const text = plain
    ? decodeBase64Url(plain)
    : html
      ? htmlToText(decodeBase64Url(html))
      : single
        ? isHtml
          ? htmlToText(decodeBase64Url(single))
          : decodeBase64Url(single)
        : undefined;
  if (text === undefined || text.trim().length === 0) {
    return undefined;
  }
  return {
    id: message.id,
    from: header(message, 'From'),
    subject: header(message, 'Subject'),
    text: text.trim(),
    received: new Date(Number(message.internalDate)),
  };
};
