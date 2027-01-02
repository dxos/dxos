//
// Copyright 2026 DXOS.org
//

import { ExplorerNamespace } from './namespace.ts';

/** Types of the nodes each space holds for its ontology and for its database, which no object backs. */
export const ONTOLOGY_NODE_TYPE = `${ExplorerNamespace.key}.ontology`;
export const DATABASE_NODE_TYPE = `${ExplorerNamespace.key}.space-explorer`;

/** Variants of the companions that browse a space beside whatever is open, and the data their surfaces match. */
export const SCHEMA_COMPANION = 'schema';
export const SCHEMA_COMPANION_DATA = `${ExplorerNamespace.key}.schema-companion`;
export const DATABASE_COMPANION = 'database';
export const DATABASE_COMPANION_DATA = `${ExplorerNamespace.key}.database-companion`;
export const OPERATIONS_COMPANION = 'operations';
export const OPERATIONS_COMPANION_DATA = `${ExplorerNamespace.key}.operations-companion`;
export const EXPLORER_COMPANION = 'neighborhood';
export const EXPLORER_COMPANION_DATA = 'neighborhood';

/** Segments of those nodes under their space, and their keys in a URL. */
export const ONTOLOGY_SEGMENT = 'ontology';
export const DATABASE_SEGMENT = 'explorer';
