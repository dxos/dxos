//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { ContentBlock } from '@dxos/types';

import { FileOperation } from '#types';

import { readEntries } from '../readers/archive.ts';
import { MAX_READ_BYTES, loadContent } from '../readers/content.ts';
import { mediaTypeOf } from '../readers/kind.ts';
import { readTables, renderTable } from '../readers/table.ts';

const BASE64_CHUNK_SIZE = 0x8000;

/** Characters of text a read shows; past this, the model is told to read the rest as data. */
const MAX_TEXT_CHARS = 100_000;

// `String.fromCharCode(...bytes)` blows the call stack / argument limit for large arrays, so the
// bytes are base64-encoded in chunks. `Buffer` isn't available in browser bundles.
const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_SIZE));
  }
  return btoa(binary);
};

const text = (value: string) =>
  ContentBlock.ContentBlockResult.make({
    content: [
      ContentBlock.Text.make({
        text:
          value.length > MAX_TEXT_CHARS
            ? `${value.slice(0, MAX_TEXT_CHARS)}\n[cut off at ${MAX_TEXT_CHARS} characters; read the rest as data]`
            : value,
      }),
    ],
  });

/**
 * Shows a model a file the way it can read it. Only PDFs and images go to the model as files: a provider rejects any
 * other media type outright, failing the whole conversation, so everything else is turned into text here.
 */
const handler: Operation.WithHandler<typeof FileOperation.Read> = FileOperation.Read.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ file, entry }) {
      const content = yield* loadContent(file, entry);
      const readTable = `\`${FileOperation.ReadTable.meta.key}\` with { file${entry === undefined ? '' : `, entry: ${JSON.stringify(entry)}`} }`;
      switch (content.kind) {
        case 'pdf':
        case 'image': {
          const url = content.dataUrl ?? `data:${content.mediaType};base64,${bytesToBase64(yield* content.bytes)}`;
          return ContentBlock.ContentBlockResult.make({
            content: [ContentBlock.File.make({ url, name: content.name, mediaType: content.mediaType })],
          });
        }
        case 'text':
          return text(new TextDecoder().decode(yield* content.bytes));
        case 'table': {
          const tables = yield* readTables({ bytes: yield* content.bytes, name: content.name });
          return text(
            [
              `"${content.name}" is a spreadsheet. To compute with its rows, read them as data with ${readTable}.`,
              ...tables.map(renderTable),
            ].join('\n\n'),
          );
        }
        case 'archive': {
          const { listed, files } = yield* readEntries(yield* content.bytes, MAX_READ_BYTES);
          const how = `Read one entry again with \`${FileOperation.Read.meta.key}\` and { file, entry: path }; a table entry's rows as data with \`${FileOperation.ReadTable.meta.key}\` and { file, entry: path }.`;
          const listing = text(
            [
              `"${content.name}" is a zip archive holding:`,
              ...listed.map(({ path, size, kind }) => `- ${path} (${kind}, ${size} bytes)`),
              how,
            ].join('\n'),
          );
          if (files === undefined) {
            return listing;
          }
          // A small archive is shown whole, so one read answers a question about any of its entries.
          const blocks: ContentBlock.ContentBlockResult['content'][number][] = [
            ContentBlock.Text.make({
              text: `"${content.name}" is a zip archive of ${listed.length} entries, each shown below. ${how}`,
            }),
          ];
          let chars = 0;
          for (const { path, size, kind } of listed) {
            const bytes = files[path];
            const heading = `== ${path} (${kind}, ${size} bytes) ==`;
            if (bytes === undefined) {
              continue;
            }
            switch (kind) {
              case 'pdf':
              case 'image': {
                const mediaType = mediaTypeOf(path);
                blocks.push(
                  ContentBlock.Text.make({ text: heading }),
                  ContentBlock.File.make({
                    url: `data:${mediaType};base64,${bytesToBase64(bytes)}`,
                    name: path,
                    mediaType,
                  }),
                );
                break;
              }
              case 'table':
              case 'text': {
                const body =
                  kind === 'text'
                    ? new TextDecoder().decode(bytes)
                    : yield* readTables({ bytes, name: path }).pipe(
                        Effect.map((tables) => tables.map(renderTable).join('\n\n')),
                        Effect.catch((error) => Effect.succeed(`[not readable as a spreadsheet: ${error.message}]`)),
                      );
                chars += body.length;
                blocks.push(ContentBlock.Text.make({ text: `${heading}\n${body}` }));
                break;
              }
              default:
                blocks.push(ContentBlock.Text.make({ text: `${heading}\nnot shown: no reader opens it.` }));
            }
          }
          return chars > MAX_TEXT_CHARS ? listing : ContentBlock.ContentBlockResult.make({ content: blocks });
        }
        case 'binary':
          return text(`"${content.name}" is ${content.mediaType}, which no reader opens; its content cannot be shown.`);
      }
    }),
  ),
);

export default handler;
