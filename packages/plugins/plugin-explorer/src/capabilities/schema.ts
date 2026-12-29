//
// Copyright 2023 DXOS.org
//

import { TagIndex } from '@dxos/schema';

import { Graph } from '#types';

/**
 * Schemas this plugin registers (the tag index holds the stars it writes), loaded on demand: the capability activates at idle,
 * so naming them here keeps them out of the plugin body's module graph.
 */
export default [Graph.Graph, TagIndex.TagIndex];
