//
// Copyright 2026 DXOS.org
//

import { ExplorerNamespace } from './namespace.ts';

/** Type of the node each space holds for its own explorer, which no object backs. */
export const SPACE_EXPLORER_NODE_TYPE = `${ExplorerNamespace.key}.space-explorer`;

/** Variants of the companions that browse a space beside whatever is open, and the data their surfaces match. */
export const SCHEMA_COMPANION = 'schema';
export const SCHEMA_COMPANION_DATA = `${ExplorerNamespace.key}.schema-companion`;
export const OBJECTS_COMPANION = 'objects';
export const OBJECTS_COMPANION_DATA = `${ExplorerNamespace.key}.objects-companion`;

/** Segment of that node under its space, and its key in a URL. */
export const SPACE_EXPLORER_SEGMENT = 'explorer';
