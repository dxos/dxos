//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Service from '@dxos/compute/Service';

import { TextStats, countText } from '../../src/contract.ts';

export default Service.provide(TextStats, {
  lifecycle: 'call',
  make: () =>
    Layer.succeed(TextStats, {
      count: ({ text }) =>
        text.length > 10_000
          ? Effect.fail(new Service.CallError({ message: 'The text is too long.' }))
          : Effect.succeed(countText(text, 'dxos')),
    }),
});
