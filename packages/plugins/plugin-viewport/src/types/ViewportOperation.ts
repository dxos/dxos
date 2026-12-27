//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/echo';
import { ContentBlock } from '@dxos/types';
import { trim } from '@dxos/util';

import * as ViewportService from './ViewportService.ts';

export const QueryGraph = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.viewport.queryGraph'),
    name: 'Query app graph',
    description: trim`
      Reads nodes of the app graph — the tree the navigation sidebar, the open planks and every
      toolbar are built from. Starts at a node id (a qualified path such as "root/<spaceId>/…"; the
      root by default) and walks its children breadth first, up to a depth and a node limit. Each node
      reports its type, label, parent, child count, the object it shows and, optionally, its actions
      with the operation keys they invoke. Read-only.
    `,
    icon: 'ph--tree-structure--regular',
  },
  input: Schema.Struct({
    id: Schema.optional(Schema.String).annotate({
      description: 'Node id to start from: a plank id from the visible surfaces, or a node id from an earlier query.',
    }),
    depth: Schema.optional(Schema.Number).annotate({
      description: 'Levels of children to include below the start node: 0 to 4, default 1.',
    }),
    limit: Schema.optional(Schema.Number).annotate({ description: 'Most nodes to return: 1 to 200, default 50.' }),
    actions: Schema.optional(Schema.Boolean).annotate({
      description: 'Include each node’s actions (toolbar and menu entries). Default false.',
    }),
  }),
  output: ViewportService.GraphQueryResult,
  services: [ViewportService.ViewportService],
}).pipe(Operation.mutation('none'));

export const ListSurfaces = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.viewport.listSurfaces'),
    name: 'Visible surfaces',
    description: trim`
      Lists what is on the user's screen right now: the layout (mode, open planks, sidebars, dialog),
      the attended (focused) items, and each visible plank or surface with its id, role, rendering
      component, label, bounds and the object it shows (DXN, typename, name). Use the ids with the
      screenshot and query-graph tools. Read-only.
    `,
    icon: 'ph--eye--regular',
  },
  input: Schema.Struct({
    limit: Schema.optional(Schema.Number).annotate({ description: 'Most surfaces to return: 1 to 200, default 40.' }),
    includeHidden: Schema.optional(Schema.Boolean).annotate({
      description: 'Also list open planks and surfaces that are scrolled off screen or not mounted. Default false.',
    }),
  }),
  output: ViewportService.VisibleSurfaces,
  services: [ViewportService.ViewportService],
}).pipe(Operation.mutation('none'));

export const CaptureSurface = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.viewport.captureSurface'),
    name: 'Screenshot surface',
    description: trim`
      Captures a PNG image of one visible plank or surface, as the user sees it, and returns it for
      you to look at. Pass an id from the visible-surfaces tool (and its role, when several surfaces
      share the id). Use it when the structure the other tools report cannot answer the question —
      layout, charts, images, colours, or what a rendering actually looks like. Read-only.
    `,
    icon: 'ph--camera--regular',
  },
  input: Schema.Struct({
    id: Schema.String.annotate({ description: 'Id of a plank or surface from the visible-surfaces tool.' }),
    role: Schema.optional(Schema.String).annotate({
      description: 'Role of the surface, to pick one when several surfaces share the id.',
    }),
    maxWidth: Schema.optional(Schema.Number).annotate({
      description: 'Widest the image may be, in pixels: 200 to 2048, default 1280.',
    }),
  }),
  output: ContentBlock.ContentBlockResult,
  services: [ViewportService.ViewportService],
}).pipe(Operation.mutation('none'));
