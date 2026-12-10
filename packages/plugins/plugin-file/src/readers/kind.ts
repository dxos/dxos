//
// Copyright 2026 DXOS.org
//

import { type FileOperation } from '#types';

/** How a file's content reaches a model: shown as a document or image, read as text, as a table, or opened as an archive. */
export type ContentKind = FileOperation.EntryKind;

const TABLE_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.ms-excel.sheet.macroenabled.12',
  'application/vnd.oasis.opendocument.spreadsheet',
  'text/csv',
  'text/tab-separated-values',
]);

const ARCHIVE_TYPES = new Set(['application/zip', 'application/x-zip-compressed']);

const TEXT_TYPES = new Set(['application/json', 'application/xml', 'application/x-ndjson', 'application/yaml']);

const EXTENSIONS: Record<string, ContentKind> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  xlsx: 'table',
  xlsm: 'table',
  xls: 'table',
  ods: 'table',
  csv: 'table',
  tsv: 'table',
  zip: 'archive',
  txt: 'text',
  md: 'text',
  json: 'text',
  xml: 'text',
  html: 'text',
  htm: 'text',
  yaml: 'text',
  yml: 'text',
  log: 'text',
};

/** Media types the model is shown natively, by kind; anything else it is shown as text or not at all. */
export const MEDIA_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
};

/**
 * The kind of content a file holds, by its media type, else by its name's extension: an upload's declared type is
 * often `application/octet-stream`, and an archive's entries carry no type at all.
 */
export const contentKind = (mediaType: string | undefined, name: string | undefined): ContentKind => {
  const type = mediaType?.split(';')[0].trim().toLowerCase();
  if (type !== undefined) {
    if (type === 'application/pdf') {
      return 'pdf';
    }
    if (type.startsWith('image/') && type !== 'image/svg+xml') {
      return 'image';
    }
    if (TABLE_TYPES.has(type)) {
      return 'table';
    }
    if (ARCHIVE_TYPES.has(type)) {
      return 'archive';
    }
    if (type.startsWith('text/') || TEXT_TYPES.has(type)) {
      return 'text';
    }
  }
  return EXTENSIONS[extension(name)] ?? 'binary';
};

/** The media type of an entry known only by its name. */
export const mediaTypeOf = (name: string): string => MEDIA_TYPES[extension(name)] ?? 'application/octet-stream';

const extension = (name: string | undefined): string => /\.([^./]+)$/.exec(name ?? '')?.[1].toLowerCase() ?? '';
