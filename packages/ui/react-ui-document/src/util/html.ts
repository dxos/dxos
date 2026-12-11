//
// Copyright 2026 DXOS.org
//

import { type Plot, serialize } from 'wordgard/doc';
import { GardState } from 'wordgard/state';

/** Serializes a document, or the document of a state, to an HTML string. */
export const toHtml = (source: Plot.Doc | GardState): string =>
  serialize(source instanceof GardState ? source.doc : source).toHTML();
