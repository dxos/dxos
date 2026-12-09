//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Ref, Type } from '@dxos/echo';
import { ContentBlock, File } from '@dxos/types';

import * as FileCapabilities from './FileCapabilities.ts';

export const Create = Operation.make({
  meta: { key: DXN.make('org.dxos.operation.file.create'), name: 'Create File', icon: 'ph--file--regular' },
  services: [Capability.Service],
  input: FileCapabilities.FileAction.CreateFileSchema.mapFields(Struct.assign({ db: Database.Database })),
  output: Schema.Struct({
    object: Type.getSchema(File.File),
  }),
});

/**
 * Where the bytes come from. Mirrors `ContentBlock.ImageSource` rather than inventing a shape — it
 * is how this repo already models "bytes, or a pointer to bytes".
 *
 * Two arms because their costs differ sharply: `base64` rides in the tool-call arguments and so
 * occupies the caller's context, while `http` is fetched by the host and never crosses it.
 */
export const FileSource = Schema.Union([
  Schema.Struct({
    type: Schema.tag('base64'),
    mediaType: Schema.String.annotate({ description: 'MIME type of the encoded bytes, e.g. image/png.' }),
    data: Schema.String.annotate({ description: 'Base64-encoded file contents.' }),
  }),
  Schema.Struct({
    type: Schema.tag('http'),
    url: Schema.String.annotate({ description: 'HTTPS URL the host downloads. Must not be a private address.' }),
  }),
]);

/**
 * Creates a file from serializable input, so an agent can reach it.
 *
 * Separate from {@link Create} rather than replacing it: `Create` takes a live browser `File`, which
 * is right for the upload UI and cannot render as JSON Schema — an operation whose input cannot is
 * dropped from the registry silently, and so is invisible to any tool caller.
 *
 * Takes the database as a service rather than an input field, which is both what makes the input
 * serializable and what forces the caller to name a space.
 */
export const CreateFromSource = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.file.createFromSource'),
    name: 'Create File From Source',
    description:
      'Creates a file in the space from base64 content or an HTTPS URL, storing it via the configured backend.',
    icon: 'ph--file-plus--regular',
  },
  input: Schema.Struct({
    source: FileSource,
    name: Schema.optional(Schema.String.annotate({ description: 'Filename to record on the file object.' })),
  }),
  output: Schema.Struct({
    object: Type.getSchema(File.File),
  }),
  services: [Database.Service, Capability.Service],
});

/**
 * Creates a file from bytes already uploaded to blob storage over a signed URL.
 *
 * The third arm alongside {@link CreateFromSource}'s two, and the one for a file that exists only
 * on the caller's disk: `base64` would have a model emit the bytes token by token, and `http`
 * requires them to already be served somewhere public. Here the caller uploads directly (see the
 * MCP server's `createUpload` tool) and passes only the id, so a screen recording costs the same
 * few tokens as a screenshot.
 *
 * No media type or size input: nothing the caller says about the bytes is trusted or needed, since
 * the blob service measured them as they arrived.
 */
export const CreateFromUpload = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.file.createFromUpload'),
    name: 'Create File From Upload',
    description:
      'Creates a file in the space from a completed direct upload, given the uploadId returned by ' +
      'the createUpload tool. Use after the upload command has succeeded.',
    icon: 'ph--upload--regular',
  },
  input: Schema.Struct({
    uploadId: Schema.String.annotate({
      description: 'The uploadId returned by createUpload, whose bytes have already been uploaded.',
    }),
    name: Schema.optional(Schema.String.annotate({ description: 'Filename to record on the file object.' })),
  }),
  output: Schema.Struct({
    object: Type.getSchema(File.File),
  }),
  services: [Database.Service, Capability.Service],
});

/** An entry of a zip archive, named by its path as `ListEntries` lists it. */
const EntryField = Schema.optional(
  Schema.String.annotate({
    description: 'A path inside the file, when the file is a zip archive: reads that entry instead of the archive.',
  }),
);

/**
 * A window onto the text a read shows. Counted in characters of the decoded text (UTF-16 code units, as a JavaScript
 * string's `length` counts them), never bytes, so an offset lines up with `text.length` and `text.slice`.
 */
export const TextRange = Schema.Struct({
  offset: Schema.Number.annotate({ description: 'The character the returned text starts at, counted from 0.' }),
  length: Schema.Number.annotate({ description: 'The number of characters returned.' }),
  total: Schema.Number.annotate({
    description:
      'The number of characters in the whole text. The text continues past this read while `offset + length < total`; ' +
      'pass `offset: offset + length` to read on.',
  }),
});
export type TextRange = Schema.Schema.Type<typeof TextRange>;

export const Read = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.file.read'),
    name: 'Read File',
    description:
      'Shows you a file: a PDF or an image as itself, text as text, a spreadsheet as its rows, a zip archive with ' +
      'every entry shown the same way (a large one as the list of its entries). Pass `entry` to read one file inside ' +
      'a zip. Text is returned up to 100,000 characters a call: `range` in the result gives the characters served and ' +
      'the total, and `offset` reads on from there. In code mode, print the result.',
    icon: 'ph--file-arrow-down--regular',
  },
  input: Schema.Struct({
    file: Ref.Ref(File.File).annotate({
      description: 'The file to read.',
    }),
    entry: EntryField,
    offset: Schema.optional(
      Schema.Number.annotate({
        description:
          'The character of the text to start at, counted from 0 in characters of the decoded text (not bytes); 0 ' +
          'when absent. Applies to what is shown as text (text files, spreadsheets, archive listings), not to a PDF ' +
          'or an image.',
      }),
    ),
    length: Schema.optional(
      Schema.Number.annotate({
        description: 'The number of characters to return from `offset`; 100,000 when absent, which is also the most.',
      }),
    ),
  }),
  output: Schema.Struct({
    ...ContentBlock.ContentBlockResult.fields,
    range: Schema.optional(
      TextRange.annotate({ description: 'The characters served and the total, when the result is one text.' }),
    ),
  }),
  services: [Database.Service],
});

/** A cell as `ReadTable` gives it: a date as an ISO string, a number as a number, an empty cell as null. */
export const Cell = Schema.NullOr(Schema.Union([Schema.String, Schema.Number, Schema.Boolean]));
export type Cell = Schema.Schema.Type<typeof Cell>;

/** One sheet of a workbook (a CSV is one sheet), with the names of all of them. */
export const Table = Schema.Struct({
  sheets: Schema.Array(Schema.String).annotate({ description: 'The names of every sheet in the workbook.' }),
  sheet: Schema.String.annotate({ description: 'The sheet these rows are from.' }),
  header: Schema.Array(Schema.String).annotate({ description: "The sheet's first non-empty row." }),
  rows: Schema.Array(Schema.Array(Cell)).annotate({
    description:
      'The rows after the header, each cell aligned with its column. Dates are ISO strings as written, with no time ' +
      'zone (`2026-10-01`, `2026-10-01T00:30:00`), numbers are numbers, empty cells are null.',
  }),
});
export type Table = Schema.Schema.Type<typeof Table>;

export const ReadTable = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.file.readTable'),
    name: 'Read Table',
    description:
      "Reads a spreadsheet's rows as data: XLSX, XLS, ODS, CSV or TSV, or one inside a zip (`entry`). Dates and " +
      "numbers are typed by the workbook's own formats; a CSV's cells are text except plain decimals.",
    icon: 'ph--table--regular',
  },
  input: Schema.Struct({
    file: Ref.Ref(File.File).annotate({ description: 'The spreadsheet, or the zip archive holding it.' }),
    entry: EntryField,
    sheet: Schema.optional(Schema.String.annotate({ description: 'The sheet to read; the first when absent.' })),
  }),
  output: Table,
  services: [Database.Service],
});

/** How an archive entry's content is read. */
export const EntryKind = Schema.Literals(['pdf', 'image', 'text', 'table', 'archive', 'binary']);
export type EntryKind = Schema.Schema.Type<typeof EntryKind>;

/** One file in an archive: its path, its uncompressed size, and how its content is read. */
export const ArchiveEntry = Schema.Struct({
  path: Schema.String,
  size: Schema.Number,
  kind: EntryKind.annotate({
    description:
      '`pdf`, `image` and `text`: read it with `file.read`; `table`: its rows with `file.readTable`; ' +
      '`archive`: a nested archive, not opened; `binary`: no reader.',
  }),
});
export type ArchiveEntry = Schema.Schema.Type<typeof ArchiveEntry>;

export const ListEntries = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.file.listEntries'),
    name: 'List Archive Entries',
    description:
      "Lists a zip archive's files as data (path, size, kind), for a program that loops over them. To look at an " +
      'archive, read it with file.read instead: that shows every entry.',
    icon: 'ph--file-zip--regular',
  },
  input: Schema.Struct({
    file: Ref.Ref(File.File).annotate({ description: 'The zip archive.' }),
  }),
  output: Schema.Struct({ entries: Schema.Array(ArchiveEntry) }),
  services: [Database.Service],
});

/**
 * Names a file's bytes to the host that will sign a download URL for them — the reverse of
 * {@link CreateFromUpload}.
 *
 * Host-internal: the MCP hosts' `createDownload` tool invokes it and signs the URL, since the
 * signing secret (EDGE) or the loopback listener (`dx mcp serve`) lives in the host, not in the
 * operation runtime. No skill lists it, so it is never offered to a model directly.
 */
export const ResolveDownload = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.file.resolveDownload'),
    name: 'Resolve File Download',
    description: 'Resolves a file to the id its host signs a download URL for.',
    icon: 'ph--file-arrow-down--regular',
  },
  input: Schema.Struct({
    file: Ref.Ref(File.File).annotate({ description: 'The file to download.' }),
  }),
  output: Schema.Struct({
    downloadId: Schema.String.annotate({
      description: 'Opaque to the caller; names the bytes to the host that signs the download URL.',
    }),
    name: Schema.optional(Schema.String),
    type: Schema.String,
    size: Schema.Number,
  }),
  services: [Database.Service],
});
