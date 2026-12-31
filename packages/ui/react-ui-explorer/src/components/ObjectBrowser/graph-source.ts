//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { Annotation, Entity, Obj, Relation, Type } from '@dxos/echo';
import type * as GraphModel from '@dxos/graph/GraphModel';
import { sidePort } from '@dxos/scene';
import { type SpaceGraphEdge, type SpaceGraphNode } from '@dxos/schema';
import { getHashHue } from '@dxos/ui-theme';
import { type ChromaticPalette, type Hue, hues } from '@dxos/ui-types';

import {
  type ObjectNavigatorDirection,
  type ObjectNavigatorEdgeGroup,
  type ObjectNavigatorNode,
  type ObjectNavigatorProperty,
  type ObjectNavigatorSource,
} from '../../model/index.ts';
import { shortTypename } from '../../util/index.ts';

/** Scalar properties a full card shows, at most; the rest of the object is one click away. */
const MAX_PROPERTIES = 6;

const isChromatic = (value: string | undefined): value is ChromaticPalette => hues.some((hue) => hue === value);

/** An object's schema icon, and its hue unless that is neutral, which would make every type look alike. */
export const objectStyle = (object: Obj.Unknown): { icon?: string; hue: Hue } => {
  const typename = Obj.getTypename(object);
  const type = Entity.getType(object);
  const schema = type != null ? Type.getSchema(type) : undefined;
  const annotation = schema ? Annotation.IconAnnotation.get(schema).pipe(Option.getOrUndefined) : undefined;
  return { icon: annotation?.icon, hue: isChromatic(annotation?.hue) ? annotation.hue : getHashHue(typename) };
};

const shortName = (typename: string | undefined) => (typename ? shortTypename(typename) : 'Relation');

const properties = (object: Obj.Unknown, label: string): ObjectNavigatorProperty[] =>
  Object.entries(object)
    .filter(
      (entry): entry is [string, string | number | boolean] =>
        entry[0] !== 'id' &&
        (typeof entry[1] === 'string' || typeof entry[1] === 'number' || typeof entry[1] === 'boolean') &&
        String(entry[1]).length > 0 &&
        String(entry[1]) !== label,
    )
    .slice(0, MAX_PROPERTIES)
    .map(([key, value]) => ({ label: key, value: String(value) }));

type Bucket = { group: Omit<ObjectNavigatorEdgeGroup, 'nodes' | 'many'>; many: boolean; nodes: string[] };

const referencePort = (property: string) => `ref:${property}`;

/**
 * Adapts a space graph (objects as nodes, references and relations as edges) to the navigator viewer.
 * References group by property on the referencing object; relations group by relation type.
 */
export const createGraphSource = (graph: GraphModel.Data<SpaceGraphNode, SpaceGraphEdge>): ObjectNavigatorSource => {
  const objects = new Map<string, Obj.Unknown>();
  for (const node of graph.nodes) {
    if (node.type === 'object' && node.data.object) {
      objects.set(node.id, node.data.object);
    }
  }

  // Edge groups per node and direction, in the order edges arrive.
  const buckets: Record<ObjectNavigatorDirection, Map<string, Map<string, Bucket>>> = {
    incoming: new Map(),
    outgoing: new Map(),
  };

  const add = (
    direction: ObjectNavigatorDirection,
    id: string,
    group: Bucket['group'],
    many: boolean,
    nodeId: string,
  ) => {
    const groups = buckets[direction].get(id) ?? new Map<string, Bucket>();
    buckets[direction].set(id, groups);
    const bucket = groups.get(group.key) ?? { group, many, nodes: [] };
    groups.set(group.key, bucket);
    if (!bucket.nodes.includes(nodeId)) {
      bucket.nodes.push(nodeId);
    }
  };

  for (const edge of graph.edges) {
    const source = objects.get(edge.source);
    if (!source || !objects.has(edge.target)) {
      continue;
    }

    if (edge.type === 'ref') {
      const property: unknown = edge.data?.property;
      if (typeof property !== 'string') {
        continue;
      }
      const port = referencePort(property);
      const value: unknown = Reflect.get(source, property);
      add(
        'outgoing',
        edge.source,
        { key: port, label: property, kind: 'reference', port },
        Array.isArray(value),
        edge.target,
      );
      // Several objects of one type referencing this node through one property read as one list of referrers.
      const key = `${shortName(Obj.getTypename(source))}.${property}`;
      add('incoming', edge.target, { key: `in:${key}`, label: key, kind: 'reference', port }, true, edge.source);
    } else if (edge.type === 'relation') {
      const relation: unknown = edge.data?.object;
      const typename = Relation.isRelation(relation) ? Entity.getTypename(relation) : undefined;
      const name = typename ? shortName(typename) : 'Relation';
      // Keyed by the full typename so same-named relations from different schemas stay apart.
      const port = `rel:${typename ?? name}`;
      add('outgoing', edge.source, { key: port, label: name, kind: 'relation', port }, true, edge.target);
      add('incoming', edge.target, { key: `in:${port}`, label: name, kind: 'relation', port }, true, edge.source);
    }
  }

  const groupsOf = (id: string, direction: ObjectNavigatorDirection): ObjectNavigatorEdgeGroup[] =>
    [...(buckets[direction].get(id)?.values() ?? [])].map(({ group, many, nodes }) => ({
      ...group,
      // A one-element set stays a list only for arrays and relation sets the schema declares as many.
      many: many && (direction === 'outgoing' || nodes.length > 1),
      nodes,
    }));

  const nodes = new Map<string, ObjectNavigatorNode>();
  for (const node of graph.nodes) {
    const object = objects.get(node.id);
    if (!object) {
      continue;
    }
    const outgoing = groupsOf(node.id, 'outgoing');
    nodes.set(node.id, {
      id: node.id,
      label: node.data.label,
      typename: shortName(Obj.getTypename(object)),
      ...objectStyle(object),
      properties: properties(object, node.data.label),
      ports: outgoing.map((group, index) => sidePort(group.port, 'right', (index + 1) / (outgoing.length + 1), 'out')),
    });
  }

  return {
    getNode: (id) => nodes.get(id),
    getEdges: (id, direction) => groupsOf(id, direction),
  };
};
