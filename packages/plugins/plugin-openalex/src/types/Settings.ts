//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { Format } from '@dxos/echo';

export const Settings = Schema.Struct({
  enabled: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Show OpenAlex in spaces',
      description: 'Institutions, authors and works appear in every open space on this device.',
    }),
  ),
  apiKey: Schema.optional(
    Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)).annotate({
      title: 'API key',
      description: 'Optional. Kept on this device; OpenAlex needs one to page past the first results.',
    }),
  ),
}).mapFields(Struct.map(Schema.mutableKey));

export interface Settings extends Schema.Schema.Type<typeof Settings> {}
