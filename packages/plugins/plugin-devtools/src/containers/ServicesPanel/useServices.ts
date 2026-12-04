//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import { useEffect, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';

/** The host the app runs in, as its resolver's services name it. */
export const HOST_ID = 'local';

/** The services the app's resolver reaches, in this host's stack and any upstream host, kept current. */
export const useServices = (): readonly ServiceBroker.ServiceInfo[] => {
  const resolver = Hooks.useCapability(Capabilities.ServiceBroker);
  const [services, setServices] = useState<readonly ServiceBroker.ServiceInfo[]>([]);
  useEffect(() => {
    const fiber = Effect.runFork(
      resolver.services.changes.pipe(Stream.runForEach((next) => Effect.sync(() => setServices(next)))),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [resolver]);
  return services;
};
