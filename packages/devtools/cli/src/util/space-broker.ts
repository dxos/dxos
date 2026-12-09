//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database } from '@dxos/echo';

/**
 * The app's broker, where plugins register their services, bound to the space a command opened: a provider scoped to
 * a space, such as one that reads the space's credentials, can only be built with one.
 */
export const spaceBrokerLayer = Layer.effect(
  ServiceBroker.ServiceBroker,
  Effect.gen(function* () {
    const broker = yield* Capability.get(Capabilities.ServiceBroker);
    return ServiceBroker.bind(broker, { space: yield* Database.spaceId });
  }),
);
