//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { ViewState } from '@dxos/react-ui-attention/types';

const OntologyLayerSchema = Schema.Struct({
  /** What the lines of the ontology are; the types' refs and relations when unset. */
  layer: Schema.optional(Schema.Literals(['semantic', 'kinetic'])),
});

export type OntologyLayerState = Schema.Schema.Type<typeof OntologyLayerSchema>;

/**
 * The layer an ontology is on (localStorage), keyed by its node. It is apart from the rest of the viewer's place so
 * that the app graph, which runs without React, can read it.
 */
export const ontologyLayerAspect = ViewState.define<
  OntologyLayerState,
  Schema.Codec.Encoded<typeof OntologyLayerSchema>
>({
  key: 'explorer-ontology-layer',
  backend: 'local',
  schema: OntologyLayerSchema,
  defaultValue: () => ({}),
});
