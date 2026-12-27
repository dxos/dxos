//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { OpaqueToolkit } from '@dxos/ai';
import * as Service from '@dxos/compute/Service';

import * as HostContext from './HostContext.ts';

/** The toolkits the host offers, merged into one provider; empty when it offers none. */
export const toolkit = Service.provide(OpaqueToolkit.OpaqueToolkitProvider, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.Toolkits).pipe(
        Effect.map((toolkits) =>
          OpaqueToolkit.providerLayer(OpaqueToolkit.merge(...Option.getOrElse(toolkits, () => []))),
        ),
      ),
    ),
});
