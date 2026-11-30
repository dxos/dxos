//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Schema from 'effect/Schema';
import type * as Stream from 'effect/Stream';

import * as Service from '@dxos/compute/Service';

/**
 * Summarizes text through an AI gateway, so only a host that has one can provide this. It has
 * methods only: its provider is built for each call, and a property or an event would outlive one.
 */
export const Contract = Service.make('org.dxos.stories.services.summarizer', {
  version: '0.1.0',
  methods: {
    summarize: { payload: Schema.Struct({ text: Schema.String }), success: Schema.String, stream: true },
  },
  properties: {},
  events: {},
});

export type Client = Service.Client<(typeof Contract)['shape']>;

/** An AI gateway: a prompt in, tokens out. */
export type GatewayApi = {
  readonly complete: (prompt: string) => Stream.Stream<string>;
};

/** The host feature a summarizer requires; only a host with an AI gateway supplies it. */
export class Gateway extends Context.Service<Gateway, GatewayApi>()('org.dxos.stories.services.feature.aiGateway') {}
