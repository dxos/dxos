//
// Copyright 2026 DXOS.org
//

import * as A from '@automerge/automerge';
import { type DocumentId, isValidDocumentId } from '@automerge/automerge-repo';
import { fromBinary } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { log } from '@dxos/log';
import { HeadsSchema } from '@dxos/protocols/buf/dxos/echo/query_pb';

import { documentIdToSedimentreeIdHex } from '../sedimentree-ids.ts';
import { type Migration } from './index.ts';

/** `<documentId>-snapshot-<hash>` and `<documentId>-incremental-<hash>`: automerge-repo 2.x's own document storage. */
const CLASSICAL_CHUNK_PATTERN = /^([1-9A-HJ-NP-Za-km-z]+)-(snapshot|incremental)-[^-]+$/;

/** What else 2.x kept beside the chunks: per-peer sync states and the adapter id. Nothing reads either any more. */
const CLASSICAL_STATE_PATTERN = /^(?:[1-9A-HJ-NP-Za-km-z]+-sync%2Dstate-.+|storage%2Dadapter%2Did)$/;

export type ClassicalImportResult = {
  /** Documents that had classical chunks. */
  documents: number;
  /** Documents whose classical history was merged into their sedimentree. */
  imported: number;
  /** Documents whose sedimentree already stood at the heads their classical chunks were saved at. */
  current: number;
  /** Documents whose import threw; their chunks are kept and a later run retries. */
  failed: number;
};

/**
 * Moves every document automerge-repo 2.x still holds as classical chunks into the Subduction backend, then deletes
 * the chunks. 2.x saved each change both ways, so a document whose sedimentree is at the heads the heads index
 * recorded for its last classical save is skipped unread; any other one (never synced through Subduction, or a save
 * interrupted between the two stores) is merged in through `repo.import`, which keeps whatever the tree has.
 *
 * Idempotent: an imported document's chunks are gone, and a rerun after a crash before the delete merges history the
 * tree already contains. Once every document is through, the heads index goes too: the engine answers heads now.
 */
export const importClassicalDocuments: Migration = {
  name: '0003_import_classical_documents',
  run: async ({ storage, withEngine }) => {
    const run = RuntimeProvider.runPromise(storage.runtime);
    const chunksByDocument = new Map<DocumentId, string[]>();
    const obsolete: string[] = [];
    for (const key of await run(listNonSubductionKeys)) {
      const documentId = CLASSICAL_CHUNK_PATTERN.exec(key)?.[1];
      if (isValidDocumentId(documentId)) {
        const keys = chunksByDocument.get(documentId) ?? [];
        keys.push(key);
        chunksByDocument.set(documentId, keys);
      } else if (CLASSICAL_STATE_PATTERN.test(key)) {
        obsolete.push(key);
      }
    }

    const result: ClassicalImportResult = { documents: chunksByDocument.size, imported: 0, current: 0, failed: 0 };
    if (chunksByDocument.size > 0) {
      const savedHeads = await run(readHeadsIndex);
      await withEngine(async ({ subduction, repo }) => {
        const treeHeads = new Map((await subduction.getAllHeads()).map(({ id, heads }) => [id, heads]));
        for (const [documentId, keys] of chunksByDocument) {
          const stored = treeHeads.get(documentIdToSedimentreeIdHex(documentId));
          const saved = savedHeads.get(documentId);
          if (stored && saved && sameHeads(stored, saved)) {
            result.current++;
            obsolete.push(...keys);
            continue;
          }
          try {
            await importDocument(repo, documentId, keys, storage.loadMany.bind(storage));
            result.imported++;
            obsolete.push(...keys);
          } catch (err) {
            result.failed++;
            log.warn('classical document import failed; keeping its chunks', { documentId, err });
          }
        }
      });
    }

    await storage.removeBatch(obsolete);
    if (result.failed === 0) {
      await run(dropHeadsIndex);
    }
    log.info('classical document import', result);
    return result.failed === 0;
  },
};

/** The two Repo calls the import needs; any `Repo`, whatever its backend's extensions, provides them. */
export type ClassicalImportRepo = {
  import(binary: Uint8Array, args: { docId: DocumentId }): Promise<unknown>;
  removeFromCache(documentId: DocumentId): Promise<void>;
};

const importDocument = async (
  repo: ClassicalImportRepo,
  documentId: DocumentId,
  keys: string[],
  loadMany: (keys: readonly string[]) => Promise<(Uint8Array | undefined)[]>,
): Promise<void> => {
  // 2.x loaded snapshots before incrementals; `loadIncremental` takes the concatenation in that order.
  const ordered = [...keys].sort((left, right) => kindRank(left) - kindRank(right));
  const chunks = (await loadMany(ordered)).filter((chunk): chunk is Uint8Array => !!chunk && chunk.length > 0);
  const doc = A.loadIncremental(A.init(), concat(chunks));
  if (A.getHeads(doc).length === 0) {
    return;
  }
  await repo.import(A.save(doc), { docId: documentId });
  await repo.removeFromCache(documentId);
};

const kindRank = (key: string): number => (CLASSICAL_CHUNK_PATTERN.exec(key)?.[2] === 'snapshot' ? 0 : 1);

const concat = (chunks: Uint8Array[]): Uint8Array => {
  const result = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
};

const sameHeads = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((head) => right.includes(head));

/** Keys only, so the scan stays on the primary-key index. */
const listNonSubductionKeys = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ key: string }>`SELECT key FROM automerge_chunks WHERE key NOT GLOB 'subduction*'`;
  return rows.map((row) => row.key);
});

const hasHeadsIndex = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    name: string;
  }>`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'automerge_heads'`;
  return rows.length > 0;
});

/** The heads 2.x recorded at each document's last classical save; a row it cannot decode counts as unknown. */
const readHeadsIndex = Effect.gen(function* () {
  const heads = new Map<string, string[]>();
  if (!(yield* hasHeadsIndex)) {
    return heads;
  }
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ document_id: string; heads: Uint8Array }>`SELECT document_id, heads FROM automerge_heads`;
  for (const row of rows) {
    try {
      heads.set(row.document_id, fromBinary(HeadsSchema, row.heads).hashes ?? []);
    } catch {
      // Unknown heads only cost this document an import.
    }
  }
  return heads;
});

const dropHeadsIndex = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TABLE IF EXISTS automerge_heads`;
  yield* sql`DROP TABLE IF EXISTS automerge_heads_migrations`;
});
