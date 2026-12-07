//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';

import { FileNamespace } from '../namespace.ts';
import * as Settings from './Settings.ts';

/**
 * Descriptor for a registered `BlobBackend` storage option, surfaced in the file plugin's
 * settings UI. Actual upload/read logic lives in the Blob backend registered on the Hypergraph
 * under `storage` (see `client.graph.registerBlobBackend`) — this type carries no behavior.
 */
export type Backend = {
  /** Display label shown in the settings UI. */
  readonly name: string;
  /** Description shown next to the backend in settings. */
  readonly description?: string;
  /**
   * `Blob.fromBytes`'s `storage` option to use when this backend is selected. Also the settings
   * key identifying this backend — one `BlobBackend` is registered per storage name, so the two
   * concepts always coincide.
   */
  readonly storage: string;
};

// Multi capability: inline-backend and edge-backend each contribute one entry.
export const Backend = Capability.make<Backend>()(`${FileNamespace.key}.capability.backend`);

export const SettingsAtom = Capability.makeSingleton<Atom.Writable<Settings.Settings>>()(
  `${FileNamespace.key}.capability.settings`,
);

export namespace FileAction {
  /** Marks a field as a file upload, so the form renders the drop zone for it. Any type is accepted. */
  export const UploadAnnotationId = `${FileNamespace.key}.annotation.upload`;

  /** One file, as `FileOperation.Create` stores it. */
  export const CreateFileSchema = Schema.Struct({
    file: Schema.instanceOf(File),
  });

  export type CreateFileForm = Schema.Schema.Type<typeof CreateFileSchema>;

  /** The create dialog's form: one drop can carry many files, each stored as its own File object. */
  export const UploadFilesSchema = Schema.Struct({
    files: Schema.NonEmptyArray(Schema.instanceOf(File)).annotate({
      [UploadAnnotationId]: true,
    }),
  });

  export type UploadFilesForm = Schema.Schema.Type<typeof UploadFilesSchema>;
}
