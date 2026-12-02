//
// Copyright 2026 DXOS.org
//

// Regenerates the City story's fixture, `src/components/Scene3DEditor/stories/covent-garden.ts`, from OpenStreetMap:
// every `way["building"]` in the box, from the Overpass API.
//   pnpm exec tsx scripts/generate-covent-garden.ts [overpass.json]
// Given a saved Overpass response it reads that instead, so the fixture rebuilds without the network.

import { readFileSync, writeFileSync } from 'node:fs';

/** About 220 m a side round Covent Garden's piazza, from St Paul's Church to the Opera House: south, west, north, east. */
const BOX = { south: 51.5111, west: -0.1241, north: 51.5131, east: -0.1209 };

const OVERPASS = 'https://overpass-api.de/api/interpreter';

/** Metres a storey stands, where a building states its levels but not its height. */
const STOREY = 3.2;

/** Metres a building stands that states neither. */
const DEFAULT_HEIGHT = 12;

/** Footprints smaller than this, in square metres, are sheds and kiosks the block reads as clutter. */
const MIN_AREA = 20;

/** How far, in metres, a simplified outline may stray from the mapped one. */
const TOLERANCE = 0.5;

type Way = {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
};

type Point = [number, number];

const EARTH = 6_371_008.8;
const center = { lat: (BOX.south + BOX.north) / 2, lon: (BOX.west + BOX.east) / 2 };

/** East and north in metres from the box's centre: an equirectangular projection, true to a centimetre at this size. */
const project = ({ lat, lon }: { lat: number; lon: number }): Point => [
  ((lon - center.lon) * Math.PI * EARTH * Math.cos((center.lat * Math.PI) / 180)) / 180,
  ((lat - center.lat) * Math.PI * EARTH) / 180,
];

const area = (ring: readonly Point[]): number =>
  ring.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length];
    return sum + x * nextY - nextX * y;
  }, 0) / 2;

const centroid = (ring: readonly Point[]): Point => [
  ring.reduce((sum, [x]) => sum + x, 0) / ring.length,
  ring.reduce((sum, [, y]) => sum + y, 0) / ring.length,
];

const offLine = ([x, y]: Point, [fromX, fromY]: Point, [toX, toY]: Point): number => {
  const length = Math.hypot(toX - fromX, toY - fromY);
  return length === 0
    ? Math.hypot(x - fromX, y - fromY)
    : Math.abs((toX - fromX) * (fromY - y) - (fromX - x) * (toY - fromY)) / length;
};

/** Douglas–Peucker over an open polyline. */
const simplify = (points: readonly Point[]): Point[] => {
  if (points.length < 3) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  let farthest = 0;
  let distance = 0;
  for (let index = 1; index < points.length - 1; index++) {
    const off = offLine(points[index], first, last);
    if (off > distance) {
      distance = off;
      farthest = index;
    }
  }
  return distance <= TOLERANCE
    ? [first, last]
    : [...simplify(points.slice(0, farthest + 1)).slice(0, -1), ...simplify(points.slice(farthest))];
};

/** Metres from a `height` tag (`24`, `24 m`), or from the levels it states. */
const heightOf = (tags: Record<string, string>): number => {
  const height = Number.parseFloat(tags.height ?? '');
  if (Number.isFinite(height) && height > 0) {
    return height;
  }
  const levels = Number.parseFloat(tags['building:levels'] ?? '');
  return Number.isFinite(levels) && levels > 0 ? levels * STOREY : DEFAULT_HEIGHT;
};

const round = (value: number): number => Math.round(value * 10) / 10 + 0;

const load = async (path: string | undefined): Promise<{ elements: Way[] }> => {
  if (path) {
    return JSON.parse(readFileSync(path, 'utf8'));
  }
  const query = `[out:json][timeout:60];way["building"](${BOX.south},${BOX.west},${BOX.north},${BOX.east});out tags geom;`;
  const response = await fetch(OVERPASS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'dxos-fixture-script' },
    body: new URLSearchParams({ data: query }),
  });
  if (!response.ok) {
    throw new Error(`Overpass answered ${response.status}.`);
  }
  return response.json();
};

const { elements } = await load(process.argv[2]);
const halfWidth = project({ lat: center.lat, lon: BOX.east })[0];
const halfDepth = project({ lat: BOX.north, lon: center.lon })[1];
const buildings = elements
  .filter((way) => way.type === 'way' && way.geometry && way.geometry.length >= 4)
  .flatMap((way) => {
    const tags = way.tags ?? {};
    // A closed way repeats its first node last.
    const mapped = (way.geometry ?? []).map(project);
    const closed = simplify(mapped);
    const ring = closed.slice(0, -1).map(([x, y]): Point => [round(x), round(y)]);
    const [x, y] = centroid(ring);
    // A building is kept whole or not at all: the box takes those that stand mostly inside it.
    if (ring.length < 3 || Math.abs(area(ring)) < MIN_AREA || Math.abs(x) > halfWidth || Math.abs(y) > halfDepth) {
      return [];
    }
    // Counter-clockwise from above, so every footprint winds one way.
    const footprint = area(ring) < 0 ? ring.reverse() : ring;
    return [
      {
        id: `w${way.id}`,
        ...(tags.name ? { name: tags.name } : {}),
        height: round(heightOf(tags)),
        footprint: footprint.flat(),
      },
    ];
  })
  .sort((first, second) => first.id.localeCompare(second.id));

const header = `//
// Copyright 2026 DXOS.org
//

// Generated by \`scripts/generate-covent-garden.ts\`; do not edit by hand.
// Data © OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright): every way["building"] in the box,
// read from the Overpass API.

`;

const fixture = {
  attribution: '© OpenStreetMap contributors, ODbL',
  box: BOX,
  buildings,
};

writeFileSync(
  new URL('../src/components/Scene3DEditor/stories/covent-garden.ts', import.meta.url),
  `${header}/** Covent Garden's buildings: footprints as east, north pairs in metres from the box's centre, heights in metres. */
export const COVENT_GARDEN: CityBlock = ${JSON.stringify(fixture, null, 2)};

export type CityBlock = {
  attribution: string;
  box: { south: number; west: number; north: number; east: number };
  buildings: { id: string; name?: string; height: number; footprint: number[] }[];
};
`,
);
console.log(`${buildings.length} buildings.`);
