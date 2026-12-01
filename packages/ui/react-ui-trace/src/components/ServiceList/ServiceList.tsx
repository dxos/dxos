//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import type * as ServiceResolver from '@dxos/compute/ServiceResolver';

import { ServiceCard } from './ServiceCard.tsx';

export type ServiceListProps = {
  /** The viewer's own host: its services are tagged local, every other host's remote. */
  hostId: string;
  services: readonly ServiceResolver.ServiceInfo[];
};

/** The services of a host and of the hosts it binds to, local first, each tagged with where it runs. */
export const ServiceList = ({ hostId, services }: ServiceListProps) => {
  const sorted = useMemo(
    () => [...services].sort((a, b) => Number(a.host !== hostId) - Number(b.host !== hostId)),
    [services, hostId],
  );
  return (
    <div className='flex flex-col gap-2 p-2' data-testid='service-list'>
      {sorted.map((service, index) => (
        <ServiceCard
          // Two providers may share an id (e.g. one tag provided twice), so the position disambiguates.
          key={`${service.host}/${service.id}/${index}`}
          service={service}
          location={service.host === hostId ? 'local' : 'remote'}
        />
      ))}
    </div>
  );
};
