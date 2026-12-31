//
// Copyright 2026 DXOS.org
//

import { type Port, sidePort } from '@dxos/scene';

import {
  type ObjectNavigatorDirection,
  type ObjectNavigatorEdgeGroup,
  type ObjectNavigatorNode,
  type ObjectNavigatorSource,
} from './types.ts';

/** A `Ref` (or `Ref[]`) property on `source`. */
export type MemoryReference = {
  source: string;
  property: string;
  /** True for a `Ref[]` property, even when it holds one element. */
  array?: boolean;
  targets: readonly string[];
};

/** A relation object of type `typename` joining `source` to `target`. */
export type MemoryRelation = {
  typename: string;
  source: string;
  target: string;
};

export type MemoryGraph = {
  nodes: readonly ObjectNavigatorNode[];
  references?: readonly MemoryReference[];
  relations?: readonly MemoryRelation[];
  /** Outbound port ids per typename, in display order (`ref:<property>` or `rel:<relation type>`). */
  ports?: Readonly<Record<string, readonly string[]>>;
};

/** Port id of a reference property or relation type on the object at its source end. */
export const referencePort = (property: string) => `ref:${property}`;
export const relationPort = (typename: string) => `rel:${typename}`;

type GroupBuilder = Omit<ObjectNavigatorEdgeGroup, 'nodes' | 'many'> & { nodes: string[]; array: boolean };

const finish = (groups: Map<string, GroupBuilder>): ObjectNavigatorEdgeGroup[] =>
  [...groups.values()].map(({ array, nodes, ...group }) => ({
    ...group,
    nodes,
    many: array || nodes.length > 1,
  }));

/**
 * A `ObjectNavigatorSource` over plain data, for stories and tests.
 * Outgoing references group by property; incoming references group by the referencing type and property
 * (`Task.assignee`, labelled `assignee`); relations group by type in both directions. A group is a set (`many`) when it comes from an
 * array property or holds more than one neighbor.
 */
export const createMemorySource = ({
  nodes,
  references = [],
  relations = [],
  ports = {},
}: MemoryGraph): ObjectNavigatorSource => {
  const withPorts = (node: ObjectNavigatorNode): ObjectNavigatorNode => {
    const ids = node.typename ? ports[node.typename] : undefined;
    if (!ids) {
      return node;
    }
    // Spread evenly down the right edge, so a canvas projection keeps the card's order.
    const nodePorts: Port[] = ids.map((id, index) => sidePort(id, 'right', (index + 1) / (ids.length + 1), 'out'));
    return { ...node, ports: nodePorts };
  };
  const nodeMap = new Map(nodes.map((node) => [node.id, withPorts(node)]));
  const add = (
    groups: Map<string, GroupBuilder>,
    key: string,
    init: Omit<GroupBuilder, 'nodes' | 'key'>,
    nodeIds: readonly string[],
  ) => {
    // Created before any target is added, so an empty array reference still yields its group (and its `0` field).
    const group = groups.get(key) ?? { key, ...init, nodes: [] };
    for (const nodeId of nodeIds) {
      if (!group.nodes.includes(nodeId)) {
        group.nodes.push(nodeId);
      }
    }
    groups.set(key, group);
  };

  const getEdges = (id: string, direction: ObjectNavigatorDirection): ObjectNavigatorEdgeGroup[] => {
    const groups = new Map<string, GroupBuilder>();
    if (direction === 'outgoing') {
      for (const ref of references) {
        if (ref.source === id) {
          add(
            groups,
            referencePort(ref.property),
            { label: ref.property, kind: 'reference', port: referencePort(ref.property), array: !!ref.array },
            ref.targets,
          );
        }
      }
      for (const rel of relations) {
        if (rel.source === id) {
          add(
            groups,
            relationPort(rel.typename),
            { label: rel.typename, kind: 'relation', port: relationPort(rel.typename), array: false },
            [rel.target],
          );
        }
      }
    } else {
      for (const ref of references) {
        if (ref.targets.includes(id)) {
          const typename = nodeMap.get(ref.source)?.typename;
          // Keyed by type as well, so `Task.assignee` and `Project.assignee` stay apart; labelled by property alone.
          const key = typename ? `ref:${typename}.${ref.property}` : `ref:${ref.property}`;
          add(
            groups,
            key,
            { label: ref.property, kind: 'reference', port: referencePort(ref.property), array: false },
            [ref.source],
          );
        }
      }
      for (const rel of relations) {
        if (rel.target === id) {
          add(
            groups,
            relationPort(rel.typename),
            { label: rel.typename, kind: 'relation', port: relationPort(rel.typename), array: false },
            [rel.source],
          );
        }
      }
    }

    return finish(groups);
  };

  return {
    getNode: (id) => nodeMap.get(id),
    getEdges,
  };
};
