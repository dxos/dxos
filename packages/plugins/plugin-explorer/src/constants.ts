//
// Copyright 2026 DXOS.org
//

import { ExplorerNamespace } from './namespace.ts';

/** Type of the node each space holds for its own explorer, which no object backs. */
export const SPACE_EXPLORER_NODE_TYPE = `${ExplorerNamespace.key}.space-explorer`;

/** Segment of that node under its space, and its key in a URL. */
export const SPACE_EXPLORER_SEGMENT = 'explorer';
