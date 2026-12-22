//
// Copyright 2026 DXOS.org
//

import { next as A, type Span } from '@automerge/automerge';
import { type Plot, type Schema } from 'wordgard/doc';

import { type Doc } from '@dxos/echo-doc';
import { getDeep } from '@dxos/util';

import { docToSpans, getMarkExpansion } from './spans.ts';

/**
 * Writes spans to the field at `path`; Automerge diffs them against the stored spans.
 * The field must have been created with its object: two peers that each created it would hold competing values,
 * and merging keeps only one of them, losing the other peer's text.
 */
export const applySpans = (root: A.Doc<unknown>, path: Doc.KeyPath, spans: Span[], schema: Schema): void => {
  if (typeof getDeep(root, path.slice()) !== 'string') {
    throw new Error(`No rich-text field at ${path.join('.')}: create it (as '') when the object is created.`);
  }
  A.updateSpans(root, path.slice(), spans, { defaultExpand: 'after', perMarkExpand: getMarkExpansion(schema) });
};

/** Replaces the rich text stored at the accessor's path with a document (e.g., to import HTML). */
export const updateDoc = (accessor: Doc.Accessor, doc: Plot.Doc): void =>
  accessor.handle.change((root) => applySpans(root, accessor.path, docToSpans(doc), doc.schema));
