//
// Copyright 2026 DXOS.org
//

import { type FragmentInput } from '@automerge/subduction';
import { blake3 } from '@noble/hashes/blake3';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { log } from '@dxos/log';

import { type SqliteStorageAdapter, SUBDUCTION_TREES_PREFIX } from '../sqlite-storage-adapter.ts';
import { type Migration, type WithMigrationEngine } from './index.ts';

/** `subduction/trees/<tree>/fragments/signed/<head>`; the blob is the same key under `fragments/blob/`. */
const FRAGMENT_RECORD_PATTERN = /^subduction\/trees\/([0-9a-f]{64})\/fragments\/signed\/([0-9a-f]{64})$/;

const fragmentBlobKey = (treeId: string, headHex: string): string =>
  `${SUBDUCTION_TREES_PREFIX}${treeId}/fragments/blob/${headHex}`;

export type FragmentRepairResult = {
  /** Fragment records inspected. */
  scanned: number;
  /** Self-checkpointed records rewritten into the valid shape. */
  rewritten: number;
  /** Self-checkpointed records that can never be rewritten: blob missing or not matching its digest. */
  skipped: number;
  /** Self-checkpointed records whose rewrite threw; the stored rows are untouched and a later run retries. */
  failed: number;
};

/**
 * Rewrites every self-checkpointed fragment in `storage` — what every client on
 * `@automerge/automerge` < 3.5 wrote, and a shape the engine reports no head for — into the valid
 * one: same head, boundary and blob; checkpoints without the head and the boundary ids. Goes
 * through `subduction.add`, which signs the new record with the engine's signer and replaces the
 * two records stored under the fragment's head. See {@link selfCheckpointRepair} for why.
 *
 * Never deletes and never edits stored bytes: a record that does not parse is not a fragment of ours
 * to touch, and one whose blob is missing or mismatched, or whose rewrite throws, is left exactly
 * as it was. Idempotent — a rewritten record no longer matches. One `add` per sedimentree, on an
 * engine of its own (see {@link WithMigrationEngine}), built only when a record needs the rewrite.
 */
export const repairSelfCheckpointedFragments = async (
  storage: SqliteStorageAdapter,
  withEngine: WithMigrationEngine,
): Promise<FragmentRepairResult> => {
  const result: FragmentRepairResult = { scanned: 0, rewritten: 0, skipped: 0, failed: 0 };
  const recordKeys = await RuntimeProvider.runPromise(storage.runtime)(listFragmentRecordKeys);
  const records = await storage.loadMany(recordKeys);
  const bySedimentree = new Map<string, Array<{ headHex: string; repair: SelfCheckpointRepair }>>();
  recordKeys.forEach((key, index) => {
    const data = records[index];
    const match = FRAGMENT_RECORD_PATTERN.exec(key);
    if (!data || !match) {
      return;
    }
    result.scanned++;
    const repair = selfCheckpointRepair(data);
    if (!repair) {
      return;
    }
    const [, treeId, headHex] = match;
    const group = bySedimentree.get(treeId) ?? [];
    group.push({ headHex, repair });
    bySedimentree.set(treeId, group);
  });

  const rewrites = new Map<string, FragmentInput[]>();
  for (const [treeId, group] of bySedimentree) {
    const blobs = await storage.loadMany(group.map(({ headHex }) => fragmentBlobKey(treeId, headHex)));
    const inputs: FragmentInput[] = [];
    group.forEach(({ headHex, repair }, index) => {
      const blob = blobs[index];
      if (!blob) {
        result.skipped++;
        return;
      }
      // The engine derives the digest from the blob it is given, so a mismatch is only caught here.
      if (!bytesEqual(blake3(blob), repair.blobDigest)) {
        log.warn('subduction fragment migration: stored blob does not match its record; leaving it', {
          sedimentreeId: treeId,
          head: headHex,
        });
        result.skipped++;
        return;
      }
      inputs.push({
        head: headHex,
        boundary: repair.boundary.map(bytesToHex),
        checkpoints: repair.checkpoints.map(bytesToHex),
        blob,
      });
    });
    if (inputs.length > 0) {
      rewrites.set(treeId, inputs);
    }
  }
  if (rewrites.size === 0) {
    return result;
  }

  await withEngine(async ({ subduction }) => {
    for (const [treeId, inputs] of rewrites) {
      try {
        await subduction.add(treeId, { fragments: inputs }, { sync: 'localOnly' });
        result.rewritten += inputs.length;
      } catch (err) {
        result.failed += inputs.length;
        log.warn('subduction fragment migration: rewrite failed; leaving the stored records', {
          sedimentreeId: treeId,
          fragments: inputs.length,
          err,
        });
      }
    }
  });
  return result;
};

/**
 * Store-wide {@link repairSelfCheckpointedFragments}. Done — and so recorded — once no rewrite
 * failed; a permanently skipped record does not hold it open, since nothing later can change it.
 */
export const selfCheckpointedFragments: Migration = {
  name: '0002_self_checkpointed_fragments',
  run: async ({ storage, withEngine }) => {
    const result = await repairSelfCheckpointedFragments(storage, withEngine);
    log.info('subduction fragment migration', result);
    return result.failed === 0;
  },
};

/** Fragment record keys only: the prefix bounds the primary-key range, and the pattern drops commits and blobs. */
const listFragmentRecordKeys = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    key: string;
  }>`SELECT key FROM automerge_chunks WHERE key GLOB ${`${SUBDUCTION_TREES_PREFIX}*/fragments/signed/*`}`;
  return rows.map((row) => row.key);
});

const bytesEqual = (left: Uint8Array, right: Uint8Array): boolean =>
  left.length === right.length && left.every((byte, index) => right[index] === byte);

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * Reads the checkpoint list out of a stored, signed sedimentree fragment record.
 *
 * Read from the stored bytes, not `subduction.getFragments`, because the scan must not need an engine (see
 * {@link repairSelfCheckpointedFragments}). A fragment that lists its own head as a checkpoint (the shape every client on `@automerge/automerge`
 * < 3.5 wrote, automerge/automerge#1559) can only be recognized from the record bytes. Such a
 * fragment never contributes a head to `getAllHeads()` (inkandswitch/subduction#306), which is
 * what makes a document look unsynced forever.
 *
 * Record layout, unchanged from `@automerge/automerge-subduction` 0.21 to `@automerge/subduction` 0.29:
 *
 * ```
 * "STF\0"[4] issuer[32] sedimentreeId[32] head[32] blobDigest[32]
 * boundaryCount:u8 checkpointCount:u16be blobSize:bijou64
 * boundary[32]×boundaryCount checkpoints[12]×checkpointCount signature[64]
 * ```
 *
 * Nothing here verifies the signature: the bytes are only inspected, never trusted as a fragment.
 * The rewrite that follows a positive match goes through the engine, which re-signs the record.
 */

const MAGIC = [0x53, 0x54, 0x46, 0x00];
const ID_LENGTH = 32;
const CHECKPOINT_PREFIX_LENGTH = 12;
const SIGNATURE_LENGTH = 64;
const HEADER_LENGTH = MAGIC.length + ID_LENGTH * 4 + 1 + 2;

export type SignedFragmentRecord = {
  issuer: Uint8Array;
  sedimentreeId: Uint8Array;
  head: Uint8Array;
  blobDigest: Uint8Array;
  boundary: Uint8Array[];
  /** Checkpoints as stored: {@link CHECKPOINT_PREFIX_LENGTH}-byte id prefixes. */
  checkpoints: Uint8Array[];
};

/**
 * Byte width of a bijou64 varint from its first byte: one byte below `0xf8`, otherwise the first
 * byte names the total width.
 */
const bijou64Width = (firstByte: number): number => (firstByte < 0xf8 ? 1 : firstByte - 0xf6);

/**
 * Parses a signed fragment record. Returns `undefined` for anything that is not exactly one
 * well-formed record (wrong magic, truncated, or trailing bytes), so a caller can skip it.
 */
export const parseSignedFragmentRecord = (bytes: Uint8Array): SignedFragmentRecord | undefined => {
  if (bytes.length < HEADER_LENGTH + 1 + SIGNATURE_LENGTH) {
    return undefined;
  }
  if (!MAGIC.every((byte, index) => bytes[index] === byte)) {
    return undefined;
  }
  let offset = MAGIC.length;
  const readId = (): Uint8Array => {
    const id = bytes.subarray(offset, offset + ID_LENGTH);
    offset += ID_LENGTH;
    return id;
  };
  const issuer = readId();
  const sedimentreeId = readId();
  const head = readId();
  const blobDigest = readId();
  const boundaryCount = bytes[offset];
  offset += 1;
  const checkpointCount = (bytes[offset] << 8) | bytes[offset + 1];
  offset += 2;
  offset += bijou64Width(bytes[offset]);
  const expectedLength =
    offset + boundaryCount * ID_LENGTH + checkpointCount * CHECKPOINT_PREFIX_LENGTH + SIGNATURE_LENGTH;
  if (bytes.length !== expectedLength) {
    return undefined;
  }
  const boundary: Uint8Array[] = [];
  for (let index = 0; index < boundaryCount; index++) {
    boundary.push(readId());
  }
  const checkpoints: Uint8Array[] = [];
  for (let index = 0; index < checkpointCount; index++) {
    checkpoints.push(bytes.subarray(offset, offset + CHECKPOINT_PREFIX_LENGTH));
    offset += CHECKPOINT_PREFIX_LENGTH;
  }
  return { issuer, sedimentreeId, head, blobDigest, boundary, checkpoints };
};

export type SelfCheckpointRepair = {
  head: Uint8Array;
  boundary: Uint8Array[];
  /** Digest of the stored blob, for a caller to check the blob it reuses against. */
  blobDigest: Uint8Array;
  /** The checkpoints to store instead: every stored prefix that is neither the head nor a boundary id. */
  checkpoints: Uint8Array[];
};

const prefixMatches = (prefix: Uint8Array, id: Uint8Array): boolean =>
  prefix.every((byte, index) => id[index] === byte);

/**
 * Detects a self-checkpointed fragment record and computes the valid shape to rewrite it into:
 * same head and boundary, checkpoints without the head and without the boundary ids. Returns
 * `undefined` when the record does not parse or does not list its own head as a checkpoint.
 */
export const selfCheckpointRepair = (bytes: Uint8Array): SelfCheckpointRepair | undefined => {
  const record = parseSignedFragmentRecord(bytes);
  if (!record) {
    return undefined;
  }
  const isHead = (prefix: Uint8Array) => prefixMatches(prefix, record.head);
  if (!record.checkpoints.some(isHead)) {
    return undefined;
  }
  const isBoundary = (prefix: Uint8Array) => record.boundary.some((id) => prefixMatches(prefix, id));
  const checkpoints = record.checkpoints.filter((prefix) => !isHead(prefix) && !isBoundary(prefix));
  return { head: record.head, boundary: record.boundary, blobDigest: record.blobDigest, checkpoints };
};
