//
// Copyright 2026 DXOS.org
//

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { DSL, type Scene, SemanticEngine } from '@dxos/diagram';
import { serviceName } from '@dxos/react-ui-trace';

/** A box in the drawing: a provider the resolver reaches, or a requirement no listed provider satisfies. */
export type ServiceNode =
  | { kind: 'service'; service: ServiceBroker.ServiceInfo }
  | { kind: 'external'; key: string; binding: ServiceBroker.Binding };

export type ServiceGraphSource = {
  /** The illustrator DSL for the graph. */
  source: string;
  /** DSL id → what the box stands for; the drawn object carries the same id. */
  nodes: Map<string, ServiceNode>;
};

export type ServiceGraphLayout = {
  objects: Scene.WorldObject[];
};

const HOST_COLOR = { local: 'light-green', remote: 'light-blue' } as const;

/** Box and cell pitch: tighter than the engine's default, so a host with dozens of services stays on a screen or two. */
const BOX = '176x56';
const GRID = '216x104';

/**
 * Writes the services as illustrator DSL: one frame per host, one box per provider, and a `depends-on` edge from each
 * provider to whatever satisfies each requirement. A requirement no listed provider satisfies (one the host supplies
 * itself, or one nothing binds) becomes a box of its own outside the frames, so every requirement is drawn.
 * Only structure goes into the source, so a service being built or called does not move anything.
 */
export const toDsl = (hostId: string, services: readonly ServiceBroker.ServiceInfo[]): ServiceGraphSource => {
  const nodes = new Map<string, ServiceNode>();
  const serviceIds = new Map<ServiceBroker.ServiceInfo, string>();
  services.forEach((service, index) => {
    serviceIds.set(service, `s${index}`);
    nodes.set(`s${index}`, { kind: 'service', service });
  });

  const hosts = new Map<string, ServiceBroker.ServiceInfo[]>();
  for (const service of services) {
    hosts.set(service.host, [...(hosts.get(service.host) ?? []), service]);
  }
  // The viewer's host first, so its frame leads the drawing.
  const hostOrder = [...hosts.keys()].sort((a, b) => Number(a !== hostId) - Number(b !== hostId));

  const lines = [`diagram flow=down box=${BOX} grid=${GRID}`];
  hostOrder.forEach((host, index) => {
    const color = host === hostId ? HOST_COLOR.local : HOST_COLOR.remote;
    lines.push(`group h${index} ${DSL.formatString(host)} color=${color} {`);
    for (const service of hosts.get(host) ?? []) {
      lines.push(
        `  node ${serviceIds.get(service)} ${DSL.formatString(serviceName(service.key))} ref=${DSL.formatString(service.id)}`,
      );
    }
    lines.push('}');
  });

  const externals = new Map<string, string>();
  const edges: string[] = [];
  for (const service of services) {
    const from = serviceIds.get(service);
    for (const requirement of service.requires) {
      const provider = findProvider(services, service, requirement);
      let to = provider && serviceIds.get(provider);
      if (!to) {
        const externalKey = `${requirement.binding}:${requirement.key}`;
        to = externals.get(externalKey);
        if (!to) {
          to = `x${externals.size}`;
          externals.set(externalKey, to);
          nodes.set(to, { kind: 'external', key: requirement.key, binding: requirement.binding });
          const style = requirement.binding === 'missing' ? 'color=red stroke=dashed' : 'color=grey stroke=dotted';
          lines.push(`node ${to} ${DSL.formatString(serviceName(requirement.key))} ${style}`);
        }
      }
      if (from && to !== from) {
        edges.push(`edge ${from} depends-on ${to}`);
      }
    }
  }

  // An empty source draws nothing, which `layout` answers without the engine.
  return { source: nodes.size > 0 ? [...lines, ...new Set(edges)].join('\n') : '', nodes };
};

/** The listed provider a requirement binds to: one in the requirer's own host when bound locally, another's when remote. */
const findProvider = (
  services: readonly ServiceBroker.ServiceInfo[],
  requirer: ServiceBroker.ServiceInfo,
  requirement: ServiceBroker.Requirement,
): ServiceBroker.ServiceInfo | undefined => {
  switch (requirement.binding) {
    case 'local':
      return services.find((service) => service.key === requirement.key && service.host === requirer.host);
    case 'remote':
      return services.find((service) => service.key === requirement.key && service.host !== requirer.host);
    default:
      return undefined;
  }
};

/**
 * Lays the graph out with the illustrator's semantic engine, with one grid-search restart so it stays interactive.
 * Takes only the source, which alone decides the layout, so callers memoize on it.
 */
export const layout = (source: string): ServiceGraphLayout => {
  if (source.length === 0) {
    return { objects: [] };
  }
  const reading = DSL.read(source);
  const solution = reading.diagram && SemanticEngine.solve(reading.diagram, { restarts: 1 });
  const { commands } = DSL.withLayout(reading, solution);
  const objects = commands.flatMap((command) => (command.op === 'upsert-object' ? [command.object] : []));
  return { objects };
};
