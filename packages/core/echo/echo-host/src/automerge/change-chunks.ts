//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';

/** The bytes every Automerge chunk starts with; see the Automerge binary format. */
const CHUNK_MAGIC = [0x85, 0x6f, 0x4a, 0x83];

/** Magic bytes, then a 4-byte checksum, then the 1-byte chunk type. */
const CHUNK_TYPE_OFFSET = 8;

const CHANGE_CHUNK_TYPES = new Set([1, 2]);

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
    if (!CHANGE_CHUNK_TYPES.has(type)) {
      throw new TypeError(`Automerge chunk of type ${type} at byte ${offset} is not a change.`);
    }
    let cursor = offset + CHUNK_TYPE_OFFSET + 1;
    let length = 0;
    for (let shift = 0; ; shift += 7) {
      if (cursor >= bytes.length) {
        throw new TypeError(`Truncated Automerge chunk length at byte ${offset}.`);
      }
      const byte = bytes[cursor++];
      length += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) {
        break;
      }
    }
    const end = cursor + length;
    if (end > bytes.length) {
      throw new TypeError(`Truncated Automerge chunk at byte ${offset}.`);
    }
    const chunk = bytes.subarray(offset, end);
    const { hash, deps } = A.decodeChange(chunk);
    changes.push({ hash, deps, bytes: chunk });
    offset = end;
  }
  return changes;
};

/** The heads of a document at `heads` once `changes` are applied, given their dependencies are in its history. */
export const headsWithChanges = (heads: readonly string[], changes: readonly EncodedChange[]): string[] => {
  const covered = new Set(changes.flatMap((change) => change.deps));
  return [...new Set([...heads, ...changes.map((change) => change.hash)])].filter((head) => !covered.has(head)).sort();
};
