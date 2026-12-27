//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

const Forex = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.script.forex'),
    name: 'Forex',
    description: 'Returns the exchange rate between two currencies.',
  },
  input: Schema.Struct({
    from: Schema.String.annotate({ description: 'The source currency' }),
    to: Schema.String.annotate({ description: 'The target currency' }),
  }),
  output: Schema.Any,
});

export default Forex.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ from: rawFrom, to: rawTo }) {
      const from = rawFrom.toUpperCase();
      const to = rawTo.toUpperCase();
      // Frankfurter answers a browser's request, so the script runs in the app as well as on EDGE.
      const res = yield* Effect.promise(() => fetch(`https://api.frankfurter.dev/v1/latest?from=${from}&to=${to}`));
      const { rates } = yield* Effect.promise(() => res.json());

      return rates[to];
    }),
  ),
);
