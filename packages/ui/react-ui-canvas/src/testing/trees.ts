//
// Copyright 2026 DXOS.org
//

// Hierarchical drawings shared by the canvas's stories and tests: one square, a lattice, nested views shallow and deep,
// a labelled frame, and objects placed across views.

import {
  type InstanceNode,
  MAJOR_GRID,
  MAJOR_GRID_RATIO,
  type Node,
  STYLE_HUES,
  type ViewId,
  type ViewNode,
  formatColor,
} from '@dxos/scene';

import { type Box, type BuilderElement, ViewBuilder, type ViewTree } from '../builder/index.ts';
import { type RenderList2D } from '../model/index.ts';
import { DEFAULT_LATTICE, DEFAULT_LAYER, DEFAULT_SHAPE_SIZE, TONES, cellBounds } from '../utils/index.ts';

/**
 * A square centred on the origin, with an unlabelled circle to its left and polygon to its right: something to
 * select and style straight away.
 */
export const createSquareTree = () => {
  const root = 'scene:root';
  // Centres two of the grid's major lines apart (a line every `MAJOR_GRID_RATIO` snap cells).
  const step = 2 * MAJOR_GRID * MAJOR_GRID_RATIO;
  const at = (offset: number) => ({
    x: offset - DEFAULT_SHAPE_SIZE.width / 2,
    y: -DEFAULT_SHAPE_SIZE.height / 2,
    ...DEFAULT_SHAPE_SIZE,
  });
  return ViewBuilder.view(root, [
    ViewBuilder.rect('square', at(0)).properties({ label: 'A' }),
    ViewBuilder.ellipse('circle', at(-step)),
    ViewBuilder.polygon('polygon', at(step)),
  ])
    .name('root')
    .build();
};

/**
 * Shapes on the default lattice, three columns by three rows around the origin: A, B, C down the first
 * column; D and E below a free cell in the second; F, a scene of its own with four ports a side, spanning
 * the top two rows of the third. Linked through the gutters, two of the links sharing gutters to show the lanes.
 */
export const createLatticeTree = () => {
  const root = 'scene:root';
  const at = (col: number, row: number, spanX = 1, spanY = 1) =>
    cellBounds({ col, row, spanX, spanY }, DEFAULT_LATTICE);
  const box = (id: string, cell: Box, label: string) => ViewBuilder.rect(id, cell).properties({ label });
  const smart = (from: string, to: string) => ViewBuilder.link('smart', from, to);
  return ViewBuilder.view(root, [
    ...[box('a', at(-1, -1), 'A'), box('b', at(-1, 0), 'B'), box('c', at(-1, 1), 'C')].map((element) =>
      element.properties({ overrides: { color: 'neutral' } }),
    ),
    box('d', at(0, 0), 'D').properties({ overrides: { color: 'green/3' } }),
    box('e', at(0, 1), 'E').properties({ overrides: { color: 'green/1' } }),
    // Unlabelled, so the scene shows its contents.
    ViewBuilder.view('f', [
      // One colour at each of its tones: outline, then strongest to lightest.
      ...TONES.map((tone, index) =>
        box(`f${index + 1}`, at(0, index - 1), `F${index + 1}`).properties({
          overrides: { color: formatColor('blue', tone) },
        }),
      ),
      smart('f1', 'f2'),
      smart('f2', 'f3'),
      smart('f3', 'f4'),
    ])
      .name('F')
      .at(at(1, -1, 1, 2))
      .properties({ overrides: { color: 'blue' }, portsPerSide: 4 }),
    smart('a', 'b'),
    smart('b', 'c'),
    smart('b', 'd'),
    smart('d', 'e'),
    smart('d', 'f'),
    // Two links that share the column gutter between B and D and the row gutter above E: they run in
    // separate lanes rather than on top of each other.
    smart('a#s2', 'e#n2'),
    smart('b#e3', 'e#n2'),
    // Level ports with only a free cell between them: the route runs straight through it.
    smart('a#e2', 'f#w1'),
  ])
    .name('root')
    .build();
};

/**
 * Three levels, every shape 256×128: A, scene B, C; inside B, D, scene E, F, with two rectangles either side
 * of E; inside E, X, Y, Z with a box above X, below Z and beside each; each level's shapes linked. Open the
 * scenes to check that a shape is the same size at the same zoom on every level.
 */
export const createNestedDeepTree = () => {
  const root = 'scene:root';
  const size = { width: 256, height: 128 };
  const at = (y: number, x = 0) => ({ x: x - size.width / 2, y: y - size.height / 2, ...size });
  const rect = (id: string, y: number, x = 0) => ViewBuilder.rect(id, at(y, x)).properties({ label: id.toUpperCase() });
  // An unlabelled box beside the column.
  const box = (id: string, y: number, x: number) => ViewBuilder.rect(id, at(y, x));
  const link = (from: string, to: string) => ViewBuilder.link('smart', from, to);
  return ViewBuilder.view(root, [
    rect('a', -256),
    ViewBuilder.view('b', [
      rect('d', -256),
      // X, Y, Z down the middle, with a box above X, below Z and either side of each.
      ViewBuilder.view('e', [
        box('n', -512, 0),
        box('xw', -256, -384),
        rect('x', -256),
        box('xe', -256, 384),
        rect('y', 0),
        box('zw', 256, -384),
        rect('z', 256),
        box('ze', 256, 384),
        box('s', 512, 0),
        link('n', 'x'),
        link('xw', 'x'),
        link('x', 'xe'),
        link('x', 'y'),
        link('y', 'z'),
        link('zw', 'z'),
        link('z', 'ze'),
        link('z', 's'),
      ])
        .at(at(0))
        .name('E'),
      rect('f', 256),
      // Two rectangles either side of E.
      rect('g', 0, -768),
      rect('h', 0, -384),
      rect('i', 0, 384),
      rect('j', 0, 768),
      link('d', 'e'),
      link('e', 'f'),
      link('g', 'h'),
      link('h', 'e'),
      link('e', 'i'),
      link('i', 'j'),
    ])
      .at(at(0))
      .name('B'),
    rect('c', 256),
    link('a', 'b'),
    link('b', 'c'),
  ])
    .name('root')
    .build();
};

/** The root view: A → B, two linked shapes and no view node, so a select-all can be grouped into an Object. */
export const createLinkedPairTree = () => {
  const size = { width: 256, height: 128 };
  const at = (x: number, y = 0) => ({ x: x - size.width / 2, y: y - size.height / 2, ...size });
  return ViewBuilder.view('scene:root', [
    ViewBuilder.rect('a', at(-256)).properties({ label: 'A' }),
    ViewBuilder.rect('b', at(256)).properties({ label: 'B' }),
    ViewBuilder.link('smart', 'a', 'b'),
  ])
    .name('root')
    .build();
};

/** The root view: A, B centred and view C, linked A → B → C; C holds D → E. */
export const createNestedSimpleTree = () => {
  const size = { width: 256, height: 128 };
  const at = (x: number, y = 0) => ({ x: x - size.width / 2, y: y - size.height / 2, ...size });
  return ViewBuilder.view('scene:root', [
    ViewBuilder.rect('a', at(-512)).properties({ label: 'A' }),
    ViewBuilder.rect('b', at(0)).properties({ label: 'B' }),
    ViewBuilder.view('c', [
      ViewBuilder.rect('d', at(-256)).properties({ label: 'D' }),
      ViewBuilder.rect('e', at(256)).properties({ label: 'E' }),
      ViewBuilder.link('smart', 'd', 'e'),
    ])
      .name('C')
      .at({ x: 512 - 192, y: -128, width: 384, height: 256 }),
    ViewBuilder.link('smart', 'a', 'b'),
    ViewBuilder.link('smart', 'b', 'c'),
  ])
    .name('root')
    .build();
};

/** A labelled view node onto a nested View of two linked shapes, beside a rectangle. */
export const createNestedViewTree = () => {
  const root = 'scene:root';
  const size = { width: 256, height: 128 };
  const at = (x: number, y = 0) => ({ x: x - size.width / 2, y: y - size.height / 2, ...size });
  return ViewBuilder.view(root, [
    ViewBuilder.rect('a', at(-384)).properties({ label: 'A' }),
    ViewBuilder.view('view', [
      ViewBuilder.rect('b', at(-192)).properties({ label: 'B' }),
      ViewBuilder.rect('c', at(192)).properties({ label: 'C' }),
      ViewBuilder.link('smart', 'b', 'c'),
    ])
      .name('Inner')
      .at({ x: 0, y: -128, width: 512, height: 256 })
      .properties({ label: 'View' }),
    ViewBuilder.link('smart', 'a', 'view'),
  ])
    .name('root')
    .build();
};

/**
 * Objects placed across views: Logo (two shapes) twice, once in the root and once inside the Section view; Card, which
 * holds a Logo of its own; and Badge, defined but placed nowhere.
 */
export const createObjectsTree = (): ViewTree => {
  const size = { width: 256, height: 128 };
  const at = (x: number, y = 0) => ({ x: x - size.width / 2, y: y - size.height / 2, ...size });
  // Placeholders, made instances below: the builder places shapes and frames, not instances.
  const placed: Record<string, ViewId> = { 'logo-1': 'logo', 'card-1': 'card', 'logo-2': 'logo', 'card-logo': 'logo' };
  const drawing = ViewBuilder.view('scene:root', [
    ViewBuilder.rect('title', at(-512, -256)).properties({ label: 'Title' }),
    ViewBuilder.rect('logo-1', at(-512, 64)),
    ViewBuilder.rect('card-1', at(0, 64)),
    ViewBuilder.view('section', [
      ViewBuilder.rect('logo-2', at(-192)),
      ViewBuilder.rect('caption', at(192)).properties({ label: 'Caption' }),
    ])
      .name('Section')
      .at({ x: 320, y: -64, width: 512, height: 256 }),
    ViewBuilder.link('smart', 'title', 'logo-1'),
  ])
    .name('root')
    .build();
  const definition = (id: ViewId, name: string, elements: Parameters<typeof ViewBuilder.view>[1]): RenderList2D => ({
    ...ViewBuilder.view(id, elements).name(name).build().views[0],
    kind: 'composite',
  });
  const composites = [
    definition('logo', 'Logo', [
      ViewBuilder.ellipse('mark', at(-128)).properties({ label: 'Mark' }),
      ViewBuilder.rect('word', at(128)).properties({ label: 'Word' }),
      ViewBuilder.link('smart', 'mark', 'word'),
    ]),
    definition('card', 'Card', [
      ViewBuilder.rect('card-logo', at(-128)),
      ViewBuilder.note('body', at(128)).properties({ label: 'Body' }),
    ]),
    definition('badge', 'Badge', [ViewBuilder.ellipse('dot', at(0)).properties({ label: 'Badge' })]),
  ];
  const toInstances = (scene: RenderList2D): RenderList2D => ({
    ...scene,
    nodes: Object.fromEntries(
      Object.entries(scene.nodes).map(([id, node]): [string, Node] => {
        const composite = placed[id];
        const instance: InstanceNode | undefined = composite
          ? { kind: 'instance', id, z: node.z, center: node.center, size: node.size, composite }
          : undefined;
        return [id, instance ?? node];
      }),
    ),
  });
  return { root: drawing.root, views: [...drawing.views, ...composites].map(toInstances) };
};

/** The four places of a two-by-two grid about the origin, in reading order. */
const QUADRANTS = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
] as const;

/** One hue per place in the grid, so a square's colour says which of its parent's four it is at every level. */
const QUADRANT_HUES = ['blue', 'teal', 'amber', 'violet'] as const;

/**
 * Scene A and its views, `levels` deep, as four squares in a two-by-two grid on every level: A holds A1 to A4, and a
 * view `id` holds `id-1` to `id-4`. A view on the last level holds A1 to A4 rather than views of its own, so the
 * drawing closes on itself and zooming through the levels reaches the first views again.
 */
export const createFractalTree = (levels: number): ViewTree => {
  const root: ViewId = 'A';
  // A square's side and the gap between squares, whole major grid cells so the squares sit on the grid.
  const side = 6 * MAJOR_GRID;
  const offset = (side + MAJOR_GRID) / 2;
  const view = (id: ViewId, scenes: readonly ViewId[]): RenderList2D => {
    const nodes = scenes.map((scene, index): ViewNode => ({
      kind: 'view',
      id: scene,
      z: `a${index}`,
      layer: DEFAULT_LAYER.id,
      center: { x: QUADRANTS[index].x * offset, y: QUADRANTS[index].y * offset },
      size: { width: side, height: side },
      scene,
      overrides: { color: QUADRANT_HUES[index] },
    }));
    return {
      id,
      name: id,
      nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
      links: {},
      layers: { [DEFAULT_LAYER.id]: DEFAULT_LAYER },
    };
  };
  const top = QUADRANTS.map((_, index) => `${root}${index + 1}`);
  const views: RenderList2D[] = [view(root, top)];
  const visit = (id: ViewId, level: number) => {
    if (level >= levels) {
      views.push(view(id, top));
      return;
    }
    const children = QUADRANTS.map((_, index) => `${id}-${index + 1}`);
    views.push(view(id, children));
    children.forEach((child) => visit(child, level + 1));
  };
  top.forEach((id) => visit(id, 1));
  return { root, views };
};

/** A generator of numbers in [0, 1) that repeats for the same seed (mulberry32 over the seed's FNV-1a hash). */
const seededRandom = (seed: string): (() => number) => {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

/** Hues for the varied drawing's elements; neutral is left out so every box reads as coloured. */
const VARIED_HUES = STYLE_HUES.filter((hue) => hue !== 'neutral');

/** A box on the major grid, in whole cells. */
type CellBox = { col: number; row: number; cols: number; rows: number };

/**
 * Up to `count` boxes of 3–8 by 2–6 major cells placed at random in a field of cells, two cells apart so links
 * have gutters to run in; centred on the origin, in px.
 */
const scatterBoxes = (random: () => number, count: number): Box[] => {
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const gap = 2;
  const field = { cols: 24, rows: 16 };
  const placed: CellBox[] = [];
  for (let index = 0; index < count; index++) {
    const cols = between(3, 8);
    const rows = between(2, 6);
    for (let attempt = 0; attempt < 200; attempt++) {
      const box = { col: between(0, field.cols - cols), row: between(0, field.rows - rows), cols, rows };
      const clear = placed.every(
        (other) =>
          box.col + box.cols + gap <= other.col ||
          other.col + other.cols + gap <= box.col ||
          box.row + box.rows + gap <= other.row ||
          other.row + other.rows + gap <= box.row,
      );
      if (clear) {
        placed.push(box);
        break;
      }
    }
  }
  const left = Math.min(...placed.map((box) => box.col));
  const top = Math.min(...placed.map((box) => box.row));
  const right = Math.max(...placed.map((box) => box.col + box.cols));
  const bottom = Math.max(...placed.map((box) => box.row + box.rows));
  // Whole cells, so the boxes stay on the major grid once centred.
  const shift = { col: Math.round((left + right) / 2), row: Math.round((top + bottom) / 2) };
  return placed.map((box) => ({
    x: (box.col - shift.col) * MAJOR_GRID,
    y: (box.row - shift.row) * MAJOR_GRID,
    width: box.cols * MAJOR_GRID,
    height: box.rows * MAJOR_GRID,
  }));
};

/** A chain through `ids` in a random order, with one more link across it half the time. */
const scatterLinks = (random: () => number, ids: readonly string[]): BuilderElement[] => {
  // Fisher–Yates, as a sort with a random comparator depends on the engine's sort.
  const order = [...ids];
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  const links = order.slice(1).map((id, index) => ViewBuilder.link('smart', order[index], id));
  if (order.length > 2 && random() < 0.5) {
    links.push(ViewBuilder.link('smart', order[0], order[order.length - 1]));
  }
  return links;
};

/**
 * Scene A and its views, `levels` deep, each laid out differently: a view `id` holds 2–4 views `id-1`, `id-2`, … of
 * different sizes, scattered and linked at random with `id` as the seed, so a view is the same on every run. A view
 * on the last level holds 2–4 linked shapes instead.
 */
export const createVariedTree = (levels: number): ViewTree => {
  const contents = (id: ViewId, level: number): BuilderElement[] => {
    const random = seededRandom(id);
    const boxes = scatterBoxes(random, 2 + Math.floor(random() * 3));
    const hue = () => VARIED_HUES[Math.floor(random() * VARIED_HUES.length)];
    const ids = boxes.map((_, index) => `${id}-${index + 1}`);
    const elements: BuilderElement[] =
      level < levels
        ? boxes.map((box, index) =>
            ViewBuilder.view(ids[index], contents(ids[index], level + 1))
              .name(ids[index])
              .at(box)
              .properties({ overrides: { color: hue() } }),
          )
        : boxes.map((box, index) =>
            (random() < 0.5 ? ViewBuilder.rect(ids[index], box) : ViewBuilder.ellipse(ids[index], box)).properties({
              label: ids[index],
              overrides: { color: hue() },
            }),
          );
    return [...elements, ...scatterLinks(random, ids)];
  };
  return ViewBuilder.view('A', contents('A', 0)).name('A').build();
};
