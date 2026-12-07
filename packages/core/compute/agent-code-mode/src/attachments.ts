//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { Obj, Relation } from '@dxos/echo';
import { ContentBlock } from '@dxos/types';

/**
 * Files and images a program printed, handed to the model as content rather than as text: a model reads a PDF or
 * an image it is shown, but cannot read one from its printed bytes.
 */
export type Attachment = ContentBlock.Image | ContentBlock.File;

/** Checked where an attachment crosses from a worker, which runs untrusted code. */
export const Attachment = Schema.Union([ContentBlock.Image, ContentBlock.File]);

/** Bytes of one attachment the model is shown; past this it is told the file is too large instead. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const MAX_DEPTH = 6;

/**
 * `values` with every image and file block in them handed to `attach` and replaced by a line saying it is attached;
 * a printed `ContentBlockResult` (what `file.read` returns) becomes its text. Unchanged when there is nowhere to
 * attach to.
 */
export const takeAttachments = (
  values: readonly unknown[],
  attach: ((attachment: Attachment) => void) | undefined,
): unknown[] => (attach === undefined ? [...values] : values.map((value) => take(value, attach, 0)));

/** `value` itself when nothing in it is attached, so an object and the containers holding one keep their identity. */
const take = (value: unknown, attach: (attachment: Attachment) => void, depth: number): unknown => {
  // An ECHO object prints as its card, which a copy of its fields would lose.
  if (
    depth > MAX_DEPTH ||
    typeof value !== 'object' ||
    value === null ||
    Obj.isObject(value) ||
    Relation.isRelation(value)
  ) {
    return value;
  }
  if (ContentBlock.isContentBlockResult(value)) {
    return value.content
      .map((block) => (block._tag === 'text' ? block.text : String(take(block, attach, depth + 1))))
      .join('\n');
  }
  if (isAttachment(value)) {
    attach(value);
    return placeholder(value);
  }
  if (Array.isArray(value)) {
    const entries = value.map((entry) => take(entry, attach, depth + 1));
    return entries.every((entry, index) => entry === value[index]) ? value : entries;
  }
  if (Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value);
    const taken = entries.map(([key, entry]) => [key, take(entry, attach, depth + 1)] as const);
    return taken.every(([, entry], index) => entry === entries[index][1]) ? value : Object.fromEntries(taken);
  }
  return value;
};

const isAttachment = (value: object): value is Attachment =>
  ('_tag' in value && value._tag === 'file' && 'url' in value && typeof value.url === 'string') ||
  ('_tag' in value && value._tag === 'image' && 'source' in value && value.source !== undefined);

const describeAttachment = (attachment: Attachment): string =>
  attachment._tag === 'file'
    ? `file${attachment.name ? ` "${attachment.name}"` : ''}${attachment.mediaType ? ` (${attachment.mediaType})` : ''}`
    : 'image';

const placeholder = (attachment: Attachment): string =>
  `[${describeAttachment(attachment)}: attached after this output, where you can read it]`;

/**
 * The attachment as the model can be shown it: a file at any URL but `data:` is read and inlined, since the prompt
 * carries a file's bytes, not a link the provider cannot follow (`blob:`, a signed storage URL). A note in its place
 * when it cannot be read or is over {@link MAX_ATTACHMENT_BYTES}.
 */
export const resolveAttachment = (
  attachment: Attachment,
  maxBytes = MAX_ATTACHMENT_BYTES,
): Effect.Effect<Attachment | string> => {
  if (attachment._tag === 'image') {
    return Effect.succeed(
      attachment.source?.type === 'base64' && base64Bytes(attachment.source.data) > maxBytes
        ? tooLarge(attachment, base64Bytes(attachment.source.data), maxBytes)
        : attachment,
    );
  }
  const declared = attachment.mediaType ?? dataUrlType(attachment.url);
  if (declared !== undefined && !SHOWN_FILE_TYPES.has(baseType(declared))) {
    return Effect.succeed(notShown(attachment, declared));
  }
  if (attachment.url.startsWith('data:')) {
    const size = base64Bytes(attachment.url.slice(attachment.url.indexOf(',') + 1));
    return Effect.succeed(size > maxBytes ? tooLarge(attachment, size, maxBytes) : attachment);
  }
  return Effect.tryPromise(async () => {
    const response = await fetch(attachment.url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return { bytes: new Uint8Array(await response.arrayBuffer()), type: response.headers.get('content-type') };
  }).pipe(
    Effect.map(({ bytes, type }): Attachment | string => {
      if (bytes.length > maxBytes) {
        return tooLarge(attachment, bytes.length, maxBytes);
      }
      const mediaType = attachment.mediaType ?? type ?? 'application/octet-stream';
      if (!SHOWN_FILE_TYPES.has(baseType(mediaType))) {
        return notShown(attachment, mediaType);
      }
      return { ...attachment, mediaType, url: `data:${mediaType};base64,${bytesToBase64(bytes)}` };
    }),
    Effect.catch((error) =>
      Effect.succeed(
        `[The ${describeAttachment(attachment)} could not be read, so it is not attached: ${error.message}]`,
      ),
    ),
  );
};

/**
 * The file types a model provider accepts. Any other one fails the request outright, and since the result stays in the
 * history, every request after it: a zip or a spreadsheet must reach the model as text, never as a file.
 */
const SHOWN_FILE_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

const baseType = (mediaType: string): string => mediaType.split(';')[0].trim().toLowerCase();

const dataUrlType = (url: string): string | undefined =>
  url.startsWith('data:') ? url.slice(5, url.search(/[;,]/)) || undefined : undefined;

const notShown = (attachment: Attachment, mediaType: string): string =>
  `[The ${describeAttachment(attachment)} is ${mediaType}, which you cannot be shown as a file, so it is not attached; ` +
  'read its content as text or data instead.]';

const tooLarge = (attachment: Attachment, size: number, maxBytes: number): string =>
  `[The ${describeAttachment(attachment)} is ${size} bytes, over the ${maxBytes}-byte limit on what you can be shown, so it is not attached.]`;

/** Decoded size of a base64 payload, without decoding it. */
const base64Bytes = (data: string): number => Math.floor((data.replace(/=+$/, '').length * 3) / 4);

const BASE64_CHUNK_SIZE = 0x8000;

/** Chunked because spreading a large array into `String.fromCharCode` exceeds the argument limit; no `Buffer` in browsers. */
export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_SIZE));
  }
  return btoa(binary);
};
