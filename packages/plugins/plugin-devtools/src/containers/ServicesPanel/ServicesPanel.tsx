//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import React, { useEffect, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import type * as ServiceResolver from '@dxos/compute/ServiceResolver';
import { ServiceList } from '@dxos/react-ui-trace';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';

/** The host this panel runs in, as its resolver's services name it. */
const HOST_ID = 'local';

/** The services the app's resolver reaches, in this host's stack and any upstream host, each tagged local or remote. */
export const ServicesPanel = () => {
  const resolver = Hooks.useCapability(Capabilities.ServiceResolver);
  const [services, setServices] = useState<readonly ServiceResolver.ServiceInfo[]>([]);

  useEffect(() => {
    const fiber = Effect.runFork(
      resolver.services.changes.pipe(Stream.runForEach((next) => Effect.sync(() => setServices(next)))),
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
