//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

export const Settings = Schema.Struct({
  /** Where Start transcription runs a new participant process: on EDGE (the default), or in this tab. */
  processHost: Schema.optional(Schema.Literals(['edge', 'local'])),
}).mapFields(Struct.map(Schema.mutableKey));

export interface Settings extends Schema.Schema.Type<typeof Settings> {}
