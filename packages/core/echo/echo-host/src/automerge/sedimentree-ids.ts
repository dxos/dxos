//
// Copyright 2026 DXOS.org
//

import { type DocumentId, documentIdToBinary, isValidDocumentId } from '@automerge/automerge-repo';
import bs58check from 'bs58check';

import { invariant } from '@dxos/invariant';

/**
 * The 64-hex sedimentree id the Subduction backend stores a document under: its 32 id bytes, the short form
 * zero-padded, exactly as the Repo derives it.
 */
export const documentIdToSedimentreeIdHex = (documentId: DocumentId): string => {
  const bytes = documentIdToBinary(documentId);
  invariant(bytes, `invalid document id: ${documentId}`);
  return bytesToHex(bytes);
};

/** Inverse of {@link documentIdToSedimentreeIdHex}: the short form when the second half is zero, as the Repo writes it. */
export const sedimentreeHexToDocumentId = (sedimentreeHex: string): DocumentId => {
  invariant(/^[0-9a-f]{64}$/.test(sedimentreeHex), `invalid sedimentree id: ${sedimentreeHex}`);
  const bytes = hexToBytes(sedimentreeHex);
  const documentId = bs58check.encode(bytes.subarray(16).every((byte) => byte === 0) ? bytes.subarray(0, 16) : bytes);
  invariant(isValidDocumentId(documentId));
  return documentId;
};

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const hexToBytes = (hex: string): Uint8Array =>
  Uint8Array.from({ length: hex.length / 2 }, (_, index) => parseInt(hex.slice(index * 2, index * 2 + 2), 16));
