//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { ServiceList } from '@dxos/react-ui-trace';
import * as Collapsible from '@dxos/react-ui/Collapsible';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { ProductCatalogProvider, catalogLog } from '../testing/product-catalog.ts';

/** The host the story's broker names its own services by. */
const HOST_ID = 'local';

/** The services the story's broker reaches, as it describes them now and as that changes. */
const useBrokerServices = (): readonly ServiceBroker.ServiceInfo[] => {
  const broker = Hooks.useCapability(Capabilities.ServiceBroker);
  const [services, setServices] = useState<readonly ServiceBroker.ServiceInfo[]>([]);
  useEffect(() => {
    const fiber = Effect.runFork(
      broker.services.changes.pipe(Stream.runForEach((next) => Effect.sync(() => setServices(next)))),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [broker]);
  return services;
};

/**
 * The service stack of the story's host: the product catalog first, with the calls the agents made to it listed under
 * its card, then every other service the broker reaches, folded until opened.
 */
export const ServicesModule = () => {
  const services = useBrokerServices();
  const calls = useSyncExternalStore(
    (listener) => catalogLog.subscribe(listener),
    () => catalogLog.calls,
  );

  const [catalog, others] = useMemo(() => {
    const isCatalog = (service: ServiceBroker.ServiceInfo) => service.id === ProductCatalogProvider.id;
    // The broker counts no calls to a provider in its own host, so the catalog's own log supplies them.
    return [
      services.filter(isCatalog).map((service) => ({ ...service, calls: calls.length })),
      services.filter((service) => !isCatalog(service)),
    ];
  }, [services, calls]);

  return (
    <Panel.Root data-testid='services-module'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Services: {services.length}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <ScrollArea.Root>
          <ScrollArea.Viewport>
            <ServiceList hostId={HOST_ID} services={catalog} />
            <div className='flex flex-col gap-1 px-3 pb-1' data-testid='services-module.calls'>
              <span className='text-sm text-fg-muted'>Product catalog calls</span>
              {calls.length === 0 && <p className='text-sm text-fg-muted'>None yet.</p>}
              {calls.map((call, index) => (
                <p key={index} className='text-sm font-mono' data-testid='services-module.call'>
                  {call.method}({call.query ? JSON.stringify(call.query) : ''}){' '}
                  <span className={call.found ? 'text-success-text' : 'text-error-text'}>
                    {call.found ? 'found' : 'not found'}
                  </span>
                </p>
              ))}
            </div>
            {/* Unmounted while closed: every card beside the chat slows the page the agents run in. */}
            <Collapsible.Root lazyMount unmountOnExit classNames='px-3 pb-2' data-testid='services-module.others'>
              <Collapsible.Trigger classNames='text-sm text-fg-muted'>
                Other services: {others.length}
              </Collapsible.Trigger>
              <Collapsible.Content>
                <ServiceList hostId={HOST_ID} services={others} />
              </Collapsible.Content>
            </Collapsible.Root>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};
