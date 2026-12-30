//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Type } from '@dxos/echo';
import { Channel, Event, File, Message, Organization, Person, Repo, Task, TaskSet, Video } from '@dxos/types';

import { MAX_FIELDS, MAX_ROUTED, bundleEdges, layoutSchema, visibleFields } from './schema-layout.ts';
import { type SchemaField, type SchemaModel, createSchemaModel } from './schema-model.ts';
import { schemaNodes } from './SchemaBrowser.tsx';

const TYPES = [
  Organization.Organization,
  Person.Person,
  Task.Task,
  TaskSet.TaskSet,
  Message.Message,
  File.File,
  Video.Video,
];

/** Types whose links can all run straight. */
const SMALL = [Person.Person, Organization.Organization, Event.Event, Repo.Repo];

describe('layoutSchema', () => {
  test('places a box for every type, none over another', ({ expect }) => {
    const { boxes } = layout(TYPES);
    expect(boxes.size).toBe(createSchemaModel(TYPES).entities.length);
    const rects = [...boxes.values()];
    const overlaps = rects.flatMap((left, index) =>
      rects
        .slice(index + 1)
        .filter(
          (right) =>
            Math.abs(left.center.x - right.center.x) < (left.size.width + right.size.width) / 2 &&
            Math.abs(left.center.y - right.center.y) < (left.size.height + right.size.height) / 2,
        ),
    );
    expect(overlaps).toEqual([]);
  });

  test('puts the one end of a to-one ref at its target', ({ expect }) => {
    const link = layout(TYPES).linkOf('org.dxos.type.person#organization>org.dxos.type.organization');
    expect(link).not.toHaveProperty('head');
    expect(link).toMatchObject({
      source: { node: 'org.dxos.type.person' },
      target: { node: 'org.dxos.type.organization' },
      label: 'organization',
      tail: 'crowsfoot',
    });
  });

  test('puts the one end of an owned list of refs at its owner', ({ expect }) => {
    const link = layout(TYPES).linkOf('org.dxos.type.task#attachments>org.dxos.type.file');
    expect(link).not.toHaveProperty('tail');
    expect(link).toMatchObject({
      source: { node: 'org.dxos.type.task' },
      target: { node: 'org.dxos.type.file' },
      head: 'crowsfoot',
    });
  });

  test('puts each type on a lattice cell of its own, the ones with no edges in the last row', ({ expect }) => {
    const { boxes, lattice } = layout([...TYPES, Channel.Channel]);
    const [first] = boxes.values();
    const cells = [...boxes.values()].map(({ center }) => [
      (center.x - first.center.x) / (lattice.width + lattice.gutterX),
      (center.y - first.center.y) / (lattice.height + lattice.gutterY),
    ]);
    expect(cells.flat().every(Number.isInteger)).toBe(true);
    expect(new Set(cells.map(String)).size).toBe(boxes.size);
    const lowest = [...boxes.values()].filter(
      ({ center }) => center.y === Math.max(...[...boxes.values()].map((box) => box.center.y)),
    );
    // A video's refs are to types outside the set, so it has no edge either.
    expect(lowest.map(({ id }) => id).toSorted()).toEqual(['org.dxos.type.channel', 'org.dxos.type.video']);
  });

  test('puts joined types of a small set in one row or column, so their links run straight', ({ expect }) => {
    const { boxes, links } = layout(SMALL);
    expect(links).toHaveLength(4);
    expect(bent({ boxes, links })).toEqual([]);
  });

  test('puts types with no edges under a small set', ({ expect }) => {
    const { boxes, links } = layout([...SMALL, Channel.Channel]);
    expect(boxes.size).toBeLessThanOrEqual(MAX_ROUTED);
    expect(bent({ boxes, links })).toEqual([]);
    const rows = [...boxes.values()].flatMap(({ id, center }) => (id === 'org.dxos.type.channel' ? [] : [center.y]));
    expect(boxes.get('org.dxos.type.channel')?.center.y).toBeGreaterThan(Math.max(...rows));
  });

  test('keeps the groups of a large set close, with few bent links', ({ expect }) => {
    const { boxes, links, lattice } = layoutModel(SPACE);
    const cells = [...boxes.values()].map(({ center }) => [
      center.x / (lattice.width + lattice.gutterX),
      center.y / (lattice.height + lattice.gutterY),
    ]);
    const span = (values: number[]) => Math.max(...values) - Math.min(...values) + 1;
    expect(new Set(cells.map(String)).size).toBe(boxes.size);
    expect(span(cells.map(([column]) => column)) * span(cells.map(([, row]) => row))).toBeLessThanOrEqual(
      boxes.size * 2,
    );
    // A type joined to five others, and three types joined to each other, cannot have every link straight.
    expect(bent({ boxes, links })).toEqual(['routine>trigger', 'employer>person']);
  });

  test('draws no edge for a ref to its own type', ({ expect }) => {
    const { linkOf } = layout([Task.Task]);
    expect(linkOf('org.dxos.type.task#dependsOn>org.dxos.type.task')).toBeUndefined();
  });

  test('places types that have no edges, and an empty set', ({ expect }) => {
    expect(layout([Organization.Organization]).boxes.size).toBe(1);
    expect(layout([]).boxes.size).toBe(0);
  });
});

describe('bundleEdges', () => {
  test('joins the refs of one type to another that have the same cardinality', ({ expect }) => {
    const { edges } = createSchemaModel([Task.Task, Person.Person]);
    const bundles = bundleEdges(edges.filter(({ to }) => to === 'org.dxos.type.person'));
    expect(bundles.map(({ label, cardinality }) => [label, cardinality])).toEqual([
      ['assignee, delegate', 'many-to-one'],
      ['history', 'many-to-many'],
    ]);
  });
});

describe('visibleFields', () => {
  test('keeps refs when some fields must go, in their own order', ({ expect }) => {
    const names = Array.from({ length: MAX_FIELDS + 2 }, (_, index) => `field${index}`);
    const fields = names.map((name, index): SchemaField => ({
      name,
      kind: index === names.length - 1 ? 'ref' : 'string',
      many: false,
    }));
    const { fields: kept, hidden } = visibleFields(fields);
    expect(kept.map(({ name }) => name)).toEqual([...names.slice(0, MAX_FIELDS - 2), names[names.length - 1]]);
    expect(hidden).toBe(3);
    expect(visibleFields(fields.slice(0, MAX_FIELDS))).toEqual({ fields: fields.slice(0, MAX_FIELDS), hidden: 0 });
  });
});

/** The joins of a space with the usual plugins on: a group of eleven types, one of six, three pairs and a type alone. */
const SPACE: SchemaModel = (() => {
  const joins = [
    ['calendar', 'feed'],
    ['calendar', 'tag-index'],
    ['mailbox', 'feed'],
    ['mailbox', 'tag-index'],
    ['mailbox', 'instructions'],
    ['mailbox', 'tag'],
    ['routine', 'instructions'],
    ['routine', 'script'],
    ['routine', 'function'],
    ['routine', 'trigger'],
    ['routine', 'cursor'],
    ['event', 'person'],
    ['has-relationship', 'person'],
    ['employer', 'person'],
    ['employer', 'organization'],
    ['person', 'organization'],
    ['has-connection', 'organization'],
    ['connection', 'access-token'],
    ['graph', 'view'],
    ['document', 'text'],
  ];
  return {
    entities: [...new Set([...joins.flat(), 'drawing'])].map((id) => ({
      id,
      kind: 'object' as const,
      typename: id,
      label: id,
      hue: 'neutral' as const,
      fields: [],
    })),
    edges: joins.map(([from, to]) => ({
      id: `${from}>${to}`,
      from,
      to,
      label: to,
      cardinality: 'many-to-one' as const,
    })),
  };
})();

const layout = (types: readonly Type.AnyEntity[]) => layoutModel(createSchemaModel(types));

const layoutModel = (model: SchemaModel) => {
  const [scene] = layoutSchema(model, schemaNodes).layouts;
  if (scene.dim !== '2d' || !scene.lattice) {
    throw new Error('Expected a 2D layout on a lattice.');
  }
  const elements = Object.values(scene.elements);
  const links = elements.filter(({ source }) => source !== undefined);
  return {
    boxes: new Map(
      elements.flatMap(({ id, center, size }) => (center && size ? [[id, { id, center, size }] as const] : [])),
    ),
    links,
    lattice: scene.lattice,
    linkOf: (id: string) => links.find((link) => link.id === id),
  };
};

/** The links whose boxes share neither a row nor a column, which therefore need a bend. */
const bent = ({ boxes, links }: Pick<ReturnType<typeof layout>, 'boxes' | 'links'>): string[] =>
  links.flatMap(({ id, source, target }) => {
    const [from, to] = [source, target].map((end) =>
      end && 'node' in end && end.node !== undefined ? boxes.get(end.node)?.center : undefined,
    );
    return from && to && (from.x === to.x || from.y === to.y) ? [] : [id];
  });
