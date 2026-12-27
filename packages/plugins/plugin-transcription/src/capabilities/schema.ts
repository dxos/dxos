//
// Copyright 2023 DXOS.org
//

import { Transcript } from '@dxos/types';

/**
 * Schemas this plugin registers, loaded on demand: the capability activates at idle,
 * so naming them here keeps them out of the plugin body's module graph.
 */
export default [Transcript.Transcript, Transcript.TranscriptEntry];
