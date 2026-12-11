//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { EdgeServices } from '@dxos/compute-runtime';
import * as Cancellation from '@dxos/compute/Cancellation';
import * as Service from '@dxos/compute/Service';

/** Exposes the call's signal, aborted when the caller cancels; cooperative, so the handler decides how to stop. */
export const cancellation = Service.provide(Cancellation.Service, {
  lifecycle: 'application',
  requires: [EdgeServices.HostContext.Abort],
  make: () =>
    Layer.effect(
      Cancellation.Service,
      Effect.map(Effect.service(EdgeServices.HostContext.Abort), ({ signal }) => ({ signal })),
    ),
});
