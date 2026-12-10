//
// Copyright 2026 DXOS.org
//

import { binaryToDocumentId, documentIdToBinary } from '@automerge/automerge-repo';

/** automerge-repo 3's Subduction layout: `subduction/ids/<tree>` and `subduction/trees/<tree>/<family>/<part>/<head>`. */
const SEDIMENTREE_KEY =
  /^subduction\/(?:ids\/([0-9a-f]{64})|trees\/([0-9a-f]{64})\/(commits|fragments)\/(signed|blob)\/[0-9a-f]{64})$/;

/**
 * The document id a sedimentree is stored for, in the short form when its second half is zero (as the Repo writes it).
 *
 * @param {string} treeHex
 * @returns {string}
 */
export const sedimentreeIdToDocumentId = (treeHex) => binaryToDocumentId(Uint8Array.from(Buffer.from(treeHex, 'hex')));

/**
 * The 64-hex sedimentree id a document is stored under, or `undefined` for an invalid id.
 *
 * @param {string} documentId
 * @returns {string | undefined}
 */
export const documentIdToSedimentreeId = (documentId) => {
  const binary = documentIdToBinary(documentId);
  return binary && Buffer.from(binary).toString('hex');
};

/**
 * Encodes a StorageKey array to SQLite TEXT (mirrors SqliteStorageAdapter.encodeKey).
 *
 * @param {string[]} key
 * @returns {string}
 */
export const encodeKey = (key) => key.map((part) => part.replaceAll('%', '%25').replaceAll('-', '%2D')).join('-');

/**
 * Decodes SQLite TEXT key back to StorageKey array (mirrors SqliteStorageAdapter.decodeKey).
 *
 * @param {string} encoded
 * @returns {string[]}
 */
export const decodeKey = (encoded) =>
  encoded.split('-').map((part) => part.replaceAll('%2D', '-').replaceAll('%25', '%'));

/**
 * Parses an automerge_chunks row key into document id and chunk kind: classical chunks (automerge-repo 2), or
 * Subduction records and tree markers (automerge-repo 3). `subduction` marks a 2.x Subduction key the 3.x migration
 * has not renamed yet.
 *
 * @param {string} encodedKey
 * @returns {{ documentId: string | null, kind: 'document' | 'snapshot' | 'incremental' | 'marker' | 'commit' | 'fragment' | 'meta' | 'subduction' | 'unknown', part?: 'signed' | 'blob' }}
 */
export const parseChunkKey = (encodedKey) => {
  if (encodedKey === encodeKey(['storage-adapter-id'])) {
    return { documentId: null, kind: 'meta' };
  }

  const sedimentree = encodedKey.match(SEDIMENTREE_KEY);
  if (sedimentree) {
    const [, markerTree, recordTree, family, part] = sedimentree;
    return markerTree
      ? { documentId: sedimentreeIdToDocumentId(markerTree), kind: 'marker' }
      : { documentId: sedimentreeIdToDocumentId(recordTree), kind: family === 'commits' ? 'commit' : 'fragment', part };
  }

  if (encodedKey.startsWith('subduction-')) {
    return { documentId: null, kind: 'subduction' };
  }

  const parts = decodeKey(encodedKey);
  if (parts.length === 1) {
    return { documentId: parts[0], kind: 'document' };
  }

  const [documentId, kind] = parts;
  if (kind === 'snapshot' || kind === 'incremental') {
    return { documentId, kind };
  }

  return { documentId: documentId ?? null, kind: 'unknown' };
};
