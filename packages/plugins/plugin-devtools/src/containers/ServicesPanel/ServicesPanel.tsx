//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import React, { useEffect, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { ServiceRuntime } from '@dxos/compute-runtime';
import * as ServiceResolver from '@dxos/compute/ServiceResolver';
import { ServiceList } from '@dxos/react-ui-trace';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';

/** The host this panel runs in, as its catalog names it. */
const HOST_ID = 'local';

/**
 * The services of this host's stack and of any upstream host it binds to, each tagged local or remote. The
 * catalogs are themselves services, reached through the resolver like everything else.
 */
export const ServicesPanel = () => {
  const resolver = Hooks.useCapability(Capabilities.ServiceResolver);
  const [services, setServices] = useState<readonly ServiceRuntime.ServiceInfo[]>([]);

  useEffect(() => {
    const fiber = Effect.runFork(
      ServiceResolver.resolve(ServiceRuntime.Catalog, {}).pipe(
        Effect.flatMap((catalog) =>
          catalog.services.changes.pipe(Stream.runForEach((next) => Effect.sync(() => setServices(next)))),
        ),
        Effect.provideService(ServiceResolver.ServiceResolver, resolver),
        Effect.scoped,
        Effect.ignore,
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [resolver]);

  const remote = services.filter((service) => service.host !== HOST_ID).length;
  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>
            {services.length - remote} local · {remote} remote
          </Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <ScrollArea.Root>
          <ScrollArea.Viewport>
            <ServiceList hostId={HOST_ID} services={services} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};
