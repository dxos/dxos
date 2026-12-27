//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { adapterContract } from '../testing/contract.ts';
import { makeSources } from '../testing/index.ts';
import * as SqliteAdapter from './SqliteAdapter.ts';

adapterContract('sqlite memory', (size, setup = []) =>
  Effect.gen(function* () {
    const { crm } = yield* makeSources(size);
    for (const statement of setup) {
      yield* crm.unsafe(statement);
    }
    return SqliteAdapter.make(crm);
  }),
);
