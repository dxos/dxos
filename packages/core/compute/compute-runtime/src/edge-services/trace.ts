//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Service from '@dxos/compute/Service';
import * as Trace from '@dxos/compute/Trace';
import { log } from '@dxos/log';
import { type TraceProtocol } from '@dxos/protocols';

import * as HostContext from './HostContext.ts';

/** Trace events forwarded to the host's trace sink; dropped when the host has none. */
export const trace = Service.provide(Trace.TraceService, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.TraceWriter).pipe(
        Effect.map(Option.match({ onNone: () => Trace.writerLayerNoop, onSome: makeTraceWriterLayer })),
      ),
    ),
});

/**
 * Backs `Trace.TraceService` with the EDGE-provided `TraceService` so that operation
 * handlers can write trace events that are forwarded to the runtime's trace sink.
 */
const makeTraceWriterLayer = (traceService: TraceProtocol.TraceService): Layer.Layer<Trace.TraceService> =>
  Layer.succeed(Trace.TraceService, {
    write: (eventType, payload) => {
      log('Writing trace event', {
        eventType: eventType.key,
      });
      traceService.write([
        {
          key: eventType.key,
          isEphemeral: eventType.isEphemeral,
          data: payload,
        },
      ]);
    },
  });
