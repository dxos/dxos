//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as KvsStore from '@dxos/effect/KvsStore';
import { type Layout as BoardLayout, type GridPosition } from '@dxos/react-ui-board';
import { CellLayout } from '@dxos/react-ui-board/types';

/** The overview's tiles, in reading order. */
export const TILES = ['latest', 'recent', 'broken', 'flaky', 'worse', 'better', 'trends', 'packages', 'flows'] as const;

export type Tile = (typeof TILES)[number];

/** Where each tile sits on a 12-column board until the viewer moves it. */
const DEFAULT_LAYOUT: Readonly<Record<Tile, GridPosition>> = {
  latest: { x: 0, y: 0, w: 6, h: 3 },
  recent: { x: 6, y: 0, w: 6, h: 3 },
  broken: { x: 0, y: 3, w: 6, h: 3 },
  flaky: { x: 6, y: 3, w: 6, h: 3 },
  worse: { x: 0, y: 6, w: 6, h: 3 },
  better: { x: 6, y: 6, w: 6, h: 3 },
  trends: { x: 0, y: 9, w: 12, h: 4 },
  packages: { x: 0, y: 13, w: 6, h: 4 },
  flows: { x: 6, y: 13, w: 6, h: 4 },
};

/** The default layout with the saved positions laid over it, so that a tile added later still has a place. */
export const overviewLayout = (saved?: Readonly<Record<string, GridPosition>>): BoardLayout => ({
  items: { ...DEFAULT_LAYOUT, ...saved },
});

/** Where this viewer moved the tiles, in this browser; empty until they do. */
export const savedLayout = KvsStore.make({
  key: 'org.dxos.plugin.qa.overview-layout',
  schema: Schema.Record(Schema.String, CellLayout),
  defaultValue: () => ({}),
});
