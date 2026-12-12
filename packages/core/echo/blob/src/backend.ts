//
// Copyright 2026 DXOS.org
//

import { type SpaceId } from '@dxos/keys';

export interface BlobPutRequest {
  spaceId: SpaceId;
  data: Uint8Array;
  contentType?: string;
  /** Lowercase hex SHA-256 digest of `data`, computed by the manager. The backend does not verify it. */
  contentHash: string;
  /** For path-addressed extension backends. */
  name?: string;
}

export interface BlobPutResponse {
  /** URI locating the stored bytes; must use a scheme the backend resolves. */
  uri: string;
}

/**
 * Moves bytes to and from a content-addressed store, keyed by lowercase hex digest.
 *
 * Declared as its own interface so a backend can be built from anything that can move bytes — the
 * hosted service, a local cache, a test double — rather than from a client class. `EdgeHttpClient`
 * has 33 public methods spanning identity, queues, functions, workflows and the plugin registry; a
 * blob backend needs these four, and taking the class would drag in the other twenty-nine.
 *
 * Deliberately carries no `Context`: that is an edge-client concern, and threading it through here
 * would make this package depend on `@dxos/context` to pass a value the blob layer never reads. The
 * registration site adapts.
 */
export interface BlobTransport {
  /** Direct URL for the stored bytes, for `<img>`/`<video>` and other non-programmatic reads. */
  url(key: string): URL;
  put(key: string, data: Uint8Array, options?: { contentType?: string }): Promise<void>;
  /** `undefined` means the key was not found. */
  get(key: string): Promise<Uint8Array | undefined>;
  has(key: string): Promise<boolean>;
  /**
   * Admits bytes already staged by a direct upload, returning the key they landed under.
   *
   * Optional because it is meaningful only for a hosted store: the bytes are moved server-side and
   * never reach this process, which is the entire reason the path exists — the uploader was an
   * agent's shell, and routing the file back through the client to hash it would undo the saving.
   */
  finalizeUpload?(uploadId: string): Promise<{ key: string; size: number; contentType?: string }>;
}

/** Bytes held by a {@link BlobStore}, with the content type they were written under. */
export interface LocalBlob {
  data: Uint8Array;
  contentType?: string;
}

/**
 * Content-addressed bytes keyed by lowercase hex digest: what a client needs from the store on its
 * device. Replication to the hosted store happens behind it, never in the caller's write path.
 */
export interface BlobStore {
  /** Stores bytes under `key`; a key already present keeps its bytes, since content addressing makes them identical. */
  put(key: string, data: Uint8Array, options?: { contentType?: string }): Promise<void>;
  /** `undefined` means the key was not found. */
  get(key: string): Promise<LocalBlob | undefined>;
  has(key: string): Promise<boolean>;
}

/**
 * The durable {@link BlobStore} on this device, together with its ledger of entries the hosted store
 * does not hold yet.
 *
 * The ledger lives beside the bytes rather than in a replicator's memory so that a write made
 * offline is still replicated after a restart.
 */
export interface LocalBlobStore extends BlobStore {
  /**
   * As {@link BlobStore.put}; an existing key only learns a missing content type. `uploaded` records
   * that the hosted store already holds the bytes (a read-through fill), and is never cleared by a
   * later write.
   */
  put(key: string, data: Uint8Array, options?: { contentType?: string; uploaded?: boolean }): Promise<void>;
  /** Keys not yet uploaded, oldest first. */
  listPending(options: { limit: number }): Promise<string[]>;
  markUploaded(key: string): Promise<void>;
}

/**
 * Implemented by pluggable blob storage backends and registered on the Hypergraph via
 * `registerBlobBackend`.
 *
 * A backend takes the capabilities it needs rather than a client — see `BlobTransport` for the
 * hosted store and `S3Host` for S3 — so it can be registered in a browser, in a headless worker, or
 * in a test without a client graph behind it.
 */
export interface BlobBackend {
  /** URI schemes this backend resolves at read time. */
  readonly schemes: readonly string[];
  /** Largest `data.byteLength` this backend accepts, in bytes. `undefined` means unlimited. */
  readonly maxSize?: number;
  put(request: BlobPutRequest): Promise<BlobPutResponse>;
  /** `undefined` means the URI was not found. Rejects on transport failure (e.g. offline). */
  get(request: { spaceId: SpaceId; uri: string }): Promise<Uint8Array | undefined>;
  has(request: { spaceId: SpaceId; uri: string }): Promise<boolean>;
  /**
   * A URL the blob renders from. The backend owns it and may hand the same URL to every caller, so a
   * caller must never revoke it.
   */
  getUrl?(request: { spaceId: SpaceId; uri: string; contentType?: string }): Promise<string | undefined>;
  /**
   * Turns a completed direct upload into a stored blob, returning its URI and what the store
   * actually received.
   *
   * The size and content type come back from the store rather than from the caller because the
   * caller never saw the bytes: a direct upload is written by a third party (an agent's `curl`), so
   * the only honest source for what landed is whatever received it.
   *
   * Implemented only by backends with a direct-upload path; `undefined` on the others, which is how
   * the manager tells "this backend cannot adopt uploads" from "the upload failed".
   */
  adoptUpload?(request: {
    spaceId: SpaceId;
    uploadId: string;
  }): Promise<{ uri: string; size: number; contentType?: string }>;
}
