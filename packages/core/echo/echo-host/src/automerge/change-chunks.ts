//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';

/** The bytes every Automerge chunk starts with; see the Automerge binary format. */
const CHUNK_MAGIC = [0x85, 0x6f, 0x4a, 0x83];

/** Magic bytes, then a 4-byte checksum, then the 1-byte chunk type. */
const CHUNK_TYPE_OFFSET = 8;

const CHANGE_CHUNK = 1;
const COMPRESSED_CHANGE_CHUNK = 2;

/** Bytes per change hash, each of a change's dependencies included. */
const HASH_BYTES = 32;

/** The checksum after the magic bytes: the first bytes of the change's hash. */
const CHECKSUM_BYTES = 4;

export type EncodedChange = {
  hash: string;
  deps: string[];
  /** The change's chunk as it was encoded, compressed or not. */
  bytes: Uint8Array;
};

/**
 * Splits concatenated Automerge change chunks, as `A.saveSince` writes them, into one entry per change.
 * Throws on a chunk that is not a change: a document chunk carries its whole history, which is not a write.
 */
export const splitChanges = (bytes: Uint8Array): EncodedChange[] => {
  const changes: EncodedChange[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    if (!CHUNK_MAGIC.every((byte, index) => bytes[offset + index] === byte)) {
      throw new TypeError(`Not an Automerge chunk at byte ${offset}.`);
    }
    const type = bytes[offset + CHUNK_TYPE_OFFSET];
    if (type !== CHANGE_CHUNK && type !== COMPRESSED_CHANGE_CHUNK) {
      throw new TypeError(`Automerge chunk of type ${type} at byte ${offset} is not a change.`);
    }
    const [length, bodyStart] = readUleb(bytes, offset + CHUNK_TYPE_OFFSET + 1, offset);
    const end = bodyStart + length;
    if (end > bytes.length) {
      throw new TypeError(`Truncated Automerge chunk at byte ${offset}.`);
    }
    const chunk = bytes.subarray(offset, end);
    // Read from the header rather than `A.decodeChange`, which hands every op to JS: one object per character of text.
    const { hash, deps } = type === CHANGE_CHUNK ? readChangeHeader(chunk, bodyStart - offset) : A.decodeChange(chunk);
    changes.push({ hash, deps, bytes: chunk });
    offset = end;
  }
  return changes;
};

/** An unsigned LEB128 at `cursor`, with the offset after it; `chunkStart` names the chunk in an error. */
const readUleb = (bytes: Uint8Array, cursor: number, chunkStart: number): [value: number, next: number] => {
  let value = 0;
  for (let shift = 0; ; shift += 7) {
    if (cursor >= bytes.length) {
      throw new TypeError(`Truncated Automerge chunk at byte ${chunkStart}.`);
    }
    const byte = bytes[cursor++];
    value += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) {
      return [value, cursor];
    }
  }
};

/**
 * An uncompressed change's hash, the SHA-256 of the chunk from its type byte, and its dependencies, which open its
 * body. Throws when the checksum, the hash's first bytes, does not match.
 */
const readChangeHeader = (chunk: Uint8Array, bodyStart: number): Pick<EncodedChange, 'hash' | 'deps'> => {
  const digest = sha256(chunk.subarray(CHUNK_TYPE_OFFSET));
  if (!digest.subarray(0, CHECKSUM_BYTES).every((byte, index) => chunk[CHUNK_MAGIC.length + index] === byte)) {
    throw new TypeError('Automerge change checksum does not match its contents.');
  }
  const [count, first] = readUleb(chunk, bodyStart, 0);
  if (first + count * HASH_BYTES > chunk.length) {
    throw new TypeError('Truncated Automerge change dependencies.');
  }
  const deps = Array.from({ length: count }, (_, index) =>
    bytesToHex(chunk.subarray(first + index * HASH_BYTES, first + (index + 1) * HASH_BYTES)),
  );
  return { hash: bytesToHex(digest), deps };
};

/** The heads of a document at `heads` once `changes` are applied, given their dependencies are in its history. */
export const headsWithChanges = (heads: readonly string[], changes: readonly EncodedChange[]): string[] => {
  const covered = new Set(changes.flatMap((change) => change.deps));
  return [...new Set([...heads, ...changes.map((change) => change.hash)])].filter((head) => !covered.has(head)).sort();
};
