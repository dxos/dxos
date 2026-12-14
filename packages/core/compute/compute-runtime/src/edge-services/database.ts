//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Service from '@dxos/compute/Service';
import { Database } from '@dxos/echo';

import * as HostContext from './HostContext.ts';

/** The call's space database; `notAvailable` for a call outside a space. */
export const database = Service.provide(Database.Service, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.SpaceDatabase).pipe(
        Effect.map(Option.match({ onNone: () => Database.notAvailable, onSome: ({ db }) => Database.layer(db) })),
      ),
    ),
});
