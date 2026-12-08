//
// Copyright 2026 DXOS.org
//

// Not imported from `@automerge/automerge-repo`: the package declares no `sideEffects`, so its entry would keep the
// whole Repo graph in every EDGE plugin bundle that reaches this client.

import { type AnyDocumentId, type AutomergeUrl, type DocumentId } from '@automerge/automerge-repo';
import bs58check from 'bs58check';

const URL_PREFIX = 'automerge:';

/** `automerge:<documentId>`, optionally followed by `/<path>`. */
const URL_PATTERN = /^automerge:([^/]+)(?:\/.*)?$/;

/** The 32 bytes of a document id: a 16-byte id is the short form of one whose second half is zero. */
const padDocumentId = (id: Uint8Array | undefined): Uint8Array | undefined => {
  if (id?.length === 32) {
    return id;
  }
  if (id?.length !== 16) {
    return undefined;
  }
  const padded = new Uint8Array(32);
  padded.set(id);
  return padded;
};

const decodeDocumentId = (value: string): Uint8Array | undefined => padDocumentId(bs58check.decodeUnsafe(value));

const isValidDocumentId = (value: string): boolean => decodeDocumentId(value) !== undefined;

/** The base58check of a 32-byte id, which uses only the first 16 bytes when the rest are zero. */
const encodeDocumentId = (id: Uint8Array): DocumentId =>
  bs58check.encode(id.subarray(16).every((byte) => byte === 0) ? id.subarray(0, 16) : id) as DocumentId;

/** `uuid`'s `validate` pattern, which automerge-repo accepts as a legacy document id. */
const UUID_PATTERN =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

/** The 16 bytes of a UUID, in order, as `uuid`'s `parse` returns them. */
const parseUuid = (uuid: string): Uint8Array =>
  Uint8Array.from(uuid.replaceAll('-', '').match(/../g) ?? [], (byte) => parseInt(byte, 16));

const isValidHead = (head: string): boolean => {
  try {
    bs58check.decode(head);
    return true;
  } catch {
    return false;
  }
};

/** The 32-byte document id of `automerge:<documentId>[/<path>][#<heads>]`, or `undefined` when `url` is not one. */
const parseDocumentId = (url: string): Uint8Array | undefined => {
  const [base, heads, ...rest] = url.split('#');
  const documentId = rest.length === 0 ? base.match(URL_PATTERN)?.[1] : undefined;
  const binary = documentId === undefined ? undefined : decodeDocumentId(documentId);
  if (binary === undefined) {
    return undefined;
  }
  if (heads !== undefined && heads !== '' && !heads.split('|').every(isValidHead)) {
    return undefined;
  }
  return binary;
};

/** Whether `value` is an Automerge URL whose document id and heads decode. */
export const isValidAutomergeUrl = (value: unknown): value is AutomergeUrl =>
  typeof value === 'string' && value.startsWith(URL_PREFIX) && parseDocumentId(value) !== undefined;

/** The URL of a whole document. */
export const stringifyAutomergeUrl = (documentId: DocumentId): AutomergeUrl =>
  `${URL_PREFIX}${documentId}` as AutomergeUrl;

/**
 * The base58check document id of a binary id, a document id, an Automerge URL, or a legacy UUID; throws on anything
 * else.
 */
export const interpretAsDocumentId = (id: AnyDocumentId): DocumentId => {
  if (id instanceof Uint8Array) {
    const binary = padDocumentId(id);
    if (binary === undefined) {
      throw new Error('Invalid binary document ID');
    }
    return encodeDocumentId(binary);
  }
  const binary = id.startsWith(URL_PREFIX) ? parseDocumentId(id) : decodeDocumentId(id);
  if (binary !== undefined) {
    return encodeDocumentId(binary);
  }
  // automerge-repo 3 no longer reads these; kept so ids stored before it still resolve.
  if (UUID_PATTERN.test(id)) {
    return bs58check.encode(parseUuid(id)) as DocumentId;
  }
  throw new Error(`Invalid AutomergeUrl: '${id}'`);
};
