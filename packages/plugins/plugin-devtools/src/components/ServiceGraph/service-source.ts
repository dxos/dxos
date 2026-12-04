//
// Copyright 2026 DXOS.org
//

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { type HypercubeEdgeGroup, type HypercubeNode, type HypercubeSource } from '@dxos/react-ui-explorer';
import { serviceName } from '@dxos/react-ui-trace';
import { sidePort } from '@dxos/scene';

import { type ServiceNode, toDsl } from './layout.ts';

const BINDING_HUE = { local: 'emerald', host: 'neutral', remote: 'sky', missing: 'red' } as const;

const requirementPort = (key: string) => `req:${key}`;

/** A box of the service graph as a Hypercube card: a provider with its host and lifecycle, or an unsatisfied requirement. */
const toCard = (id: string, node: ServiceNode, hostId: string): HypercubeNode => {
  if (node.kind === 'external') {
    return {
      id,
      label: serviceName(node.key),
      typename: node.binding,
      icon: node.binding === 'missing' ? 'ph--warning--regular' : 'ph--plug--regular',
      hue: BINDING_HUE[node.binding],
      description: node.key,
    };
  }

  const { service } = node;
  const local = service.host === hostId;
  return {
    id,
    label: serviceName(service.key),
    typename: service.kind,
    icon: service.kind === 'contract' ? 'ph--handshake--regular' : 'ph--plugs-connected--regular',
    hue: local ? 'emerald' : 'sky',
    description: service.key,
    properties: [
      { label: 'Host', value: service.host },
      { label: 'Lifecycle', value: service.lifecycle },
      ...(service.version ? [{ label: 'Version', value: service.version }] : []),
      ...(service.methods.length > 0 ? [{ label: 'Methods', value: service.methods.join(', ') }] : []),
      { label: 'Calls', value: String(service.calls) },
    ],
    // One port per requirement, so the focused card draws each as a field level with its arrow.
    ports: service.requires.map((requirement, index, all) =>
      sidePort(requirementPort(requirement.key), 'right', (index + 1) / (all.length + 1), 'out'),
    ),
  };
};

/**
 * The service graph as a Hypercube source: a provider's descendants are what it requires (one field per requirement),
 * its ancestors are the providers that require it, grouped by how they bind.
 */
export const createServiceSource = (
  hostId: string,
  services: readonly ServiceBroker.ServiceInfo[],
): HypercubeSource => {
  const { nodes, edges } = toDsl(hostId, services);
  const cards = new Map([...nodes].map(([id, node]) => [id, toCard(id, node, hostId)]));

  // The requirement each edge stands for, so both ends can label it.
  const requirementOf = (from: string, to: string): ServiceBroker.Requirement | undefined => {
    const requirer = nodes.get(from);
    const target = nodes.get(to);
    if (requirer?.kind !== 'service' || !target) {
      return undefined;
    }
    const key = target.kind === 'service' ? target.service.key : target.key;
    return requirer.service.requires.find((requirement) => requirement.key === key);
  };

  const getEdges = (id: string, direction: 'incoming' | 'outgoing'): HypercubeEdgeGroup[] => {
    if (direction === 'outgoing') {
      return edges
        .filter(({ from }) => from === id)
        .flatMap(({ from, to }) => {
          const requirement = requirementOf(from, to);
          if (!requirement) {
            return [];
          }
          const port = requirementPort(requirement.key);
          return [{ key: port, label: requirement.binding, kind: 'reference', port, many: false, nodes: [to] }];
        });
    }

    const groups = new Map<string, HypercubeEdgeGroup & { nodes: string[] }>();
    for (const { from, to } of edges) {
      if (to !== id) {
        continue;
      }
      const requirement = requirementOf(from, to);
      if (!requirement) {
        continue;
      }
      const key = `in:${requirement.binding}`;
      const group = groups.get(key) ?? {
        key,
        label: `${requirement.binding} dependents`,
        kind: 'reference' as const,
        port: requirementPort(requirement.key),
        many: false,
        nodes: [],
      };
      group.nodes.push(from);
      groups.set(key, group);
    }
    return [...groups.values()].map((group) => ({ ...group, many: group.nodes.length > 1 }));
  };

  return { getNode: (id) => cards.get(id), getEdges };
};
