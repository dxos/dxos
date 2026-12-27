//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { type ContentBlock, type Message } from '@dxos/types';

/** The parts of a mail message the classifier and parsers read. */
export type MailText = {
  /** The provider's id for the message (a Gmail message id), else its ECHO object id. */
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  /** The body as plain text: the `text/plain` part, else the `text/html` part with its markup removed. */
  readonly text: string;
  /** When the message was sent. */
  readonly received: Date;
};

/** Decodes base64url body data (as Gmail serves it) as UTF-8 with web APIs only, so the pipeline also runs in a browser. */
export const decodeBase64Url = (data: string): string => {
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/** Encodes UTF-8 text as base64url body data. */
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

/** The text block of `message` with the given MIME type; a block without one is plain text. */
const textBlock = (message: Message.Message, mimeType: string): string | undefined =>
  message.blocks.find(
    (block): block is ContentBlock.Text =>
      block._tag === 'text' && (block.mimeType ?? 'text/plain') === mimeType && block.text.trim().length > 0,
  )?.text;

/** `Name <email>`, the form a `From` header takes, which the parsers read the bank's domain from. */
const fromOf = ({ sender }: Message.Message): string =>
  sender.email ? (sender.name ? `${sender.name} <${sender.email}>` : sender.email) : (sender.name ?? '');

/**
 * Reads the sender, subject and text body of a mail message as mail sync stores it: the `text/plain` block, else the
 * `text/html` block with its markup removed, else a `text/markdown` block. `undefined` when it has no text body.
 */
export const toMailText = (message: Message.Message): MailText | undefined => {
  const plain = textBlock(message, 'text/plain');
  const html = textBlock(message, 'text/html');
  const text = plain ?? (html !== undefined ? htmlToText(html) : textBlock(message, 'text/markdown'));
  if (text === undefined || text.trim().length === 0) {
    return undefined;
  }
  const subject = message.properties?.subject;
  return {
    id: Obj.getMeta(message).keys[0]?.id ?? message.id,
    from: fromOf(message),
    subject: typeof subject === 'string' ? subject : '',
    text: text.trim(),
    received: new Date(message.created),
  };
};
