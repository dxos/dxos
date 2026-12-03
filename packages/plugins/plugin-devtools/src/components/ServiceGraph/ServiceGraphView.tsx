//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { ServiceCard } from '@dxos/react-ui-trace';
import { mx } from '@dxos/ui-theme';

import { type ServiceNode } from './layout.ts';
import { type ServiceArrangement, ServiceGraph } from './ServiceGraph.tsx';

export type ServiceGraphViewProps = {
  hostId: string;
  services: readonly ServiceBroker.ServiceInfo[];
  arrangement?: ServiceArrangement;
  /** Where the selected provider's card sits: under the graph in a narrow panel, beside it in an article. */
  orientation?: 'vertical' | 'horizontal';
};

/** The service graph with the card of the selected provider. */
export const ServiceGraphView = ({
  hostId,
  services,
  arrangement,
  orientation = 'vertical',
}: ServiceGraphViewProps) => {
  const [selected, setSelected] = useState<{ id: string; node: ServiceNode }>();
  // The card follows the live service list, not the snapshot taken at selection.
  const service = useMemo(() => {
    const node = selected?.node;
    return node?.kind === 'service'
      ? (services.find(({ host, id }) => host === node.service.host && id === node.service.id) ?? node.service)
      : undefined;
  }, [selected, services]);

  return (
    <div className={mx('dx-fill flex', orientation === 'vertical' ? 'flex-col' : 'flex-row')}>
      <div className='relative dx-grow'>
        <ServiceGraph
          hostId={hostId}
          services={services}
          arrangement={arrangement}
          selected={selected?.id}
          onSelect={(id, node) => setSelected(id && node ? { id, node } : undefined)}
        />
      </div>
      {service && (
        <div
          className={mx('shrink-0 overflow-auto p-2', orientation === 'vertical' ? 'max-h-[40%]' : 'w-[22rem]')}
          data-testid='service-graph.selection'
        >
          <ServiceCard service={service} location={service.host === hostId ? 'local' : 'remote'} />
        </div>
      )}
    </div>
  );
};
