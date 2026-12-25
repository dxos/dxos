//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';

/** Counts the words and characters of a text; every sample service implements it. */
export const TextStats = Service.make('org.dxos.contract.textStats', {
  version: '0.1.0',
  methods: {
    count: {
      payload: Schema.Struct({ text: Schema.String }),
      success: Schema.Struct({ words: Schema.Number, characters: Schema.Number, by: Schema.String }),
    },
  },
  properties: {},
  events: {},
});

/** The counting every flavour shares; `by` names the flavour, so a caller can see which one answered. */
export const countText = (text: string, by: string) => ({
  words: text.split(/\s+/).filter(Boolean).length,
  characters: text.length,
  by,
});
