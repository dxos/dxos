//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { BaseError } from '@dxos/errors';

/** The node or surface asked for is not in the app graph or not on screen. */
export class NotFoundError extends BaseError.extend('ViewportNotFoundError', 'Not found in the viewport.') {}

/** The host could not read or capture the viewport. */
export class CaptureError extends BaseError.extend('ViewportCaptureError', 'Failed to capture the viewport.') {}

export type Failure = NotFoundError | CaptureError;

/** An ECHO object summarized to its identity, so a result stays O(nodes) rather than O(space). */
export const Subject = Schema.Struct({
  dxn: Schema.optional(Schema.String),
  typename: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  id: Schema.optional(Schema.String),
});
export type Subject = Schema.Schema.Type<typeof Subject>;

/** An app-graph action: what a toolbar or menu entry for the node would invoke. */
export const Action = Schema.Struct({
  id: Schema.String,
  label: Schema.optional(Schema.String),
  icon: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean),
  operation: Schema.optional(Schema.String).annotate({ description: 'Operation key the action invokes, if any.' }),
  group: Schema.optional(Schema.Boolean),
});
export type Action = Schema.Schema.Type<typeof Action>;

export const GraphNode = Schema.Struct({
  id: Schema.String.annotate({ description: 'Qualified graph path; the id the layout opens.' }),
  type: Schema.String,
  label: Schema.optional(Schema.String),
  parent: Schema.optional(Schema.String),
  depth: Schema.Number,
  childCount: Schema.Number,
  subject: Schema.optional(Subject),
  actions: Schema.optional(Schema.Array(Action)),
});
export type GraphNode = Schema.Schema.Type<typeof GraphNode>;

export const GraphQuery = Schema.Struct({
  id: Schema.optional(Schema.String),
  depth: Schema.optional(Schema.Number),
  limit: Schema.optional(Schema.Number),
  actions: Schema.optional(Schema.Boolean),
});
export type GraphQuery = Schema.Schema.Type<typeof GraphQuery>;

export const GraphQueryResult = Schema.Struct({
  nodes: Schema.Array(GraphNode),
  truncated: Schema.Boolean.annotate({ description: 'More nodes were reachable within the depth than the limit.' }),
});
export type GraphQueryResult = Schema.Schema.Type<typeof GraphQueryResult>;

export const Bounds = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
});
export type Bounds = Schema.Schema.Type<typeof Bounds>;

/** `plank` is an open deck plank, `attendable` another attention region, `surface` a mounted React surface. */
export const SurfaceKind = Schema.Literals(['plank', 'attendable', 'surface']);
export type SurfaceKind = Schema.Schema.Type<typeof SurfaceKind>;

export const Surface = Schema.Struct({
  id: Schema.String,
  kind: SurfaceKind,
  role: Schema.optional(Schema.String),
  component: Schema.optional(Schema.String),
  type: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  subject: Schema.optional(Subject),
  attended: Schema.Boolean,
  mounted: Schema.Boolean.annotate({ description: 'Whether the surface has an element in the document.' }),
  visible: Schema.Boolean.annotate({ description: 'Whether that element intersects the window.' }),
  bounds: Schema.optional(Bounds),
});
export type Surface = Schema.Schema.Type<typeof Surface>;

export const Layout = Schema.Struct({
  mode: Schema.String,
  workspace: Schema.String,
  active: Schema.Array(Schema.String),
  inactive: Schema.Array(Schema.String),
  dialogOpen: Schema.Boolean,
  sidebarOpen: Schema.Boolean,
  complementarySidebarOpen: Schema.Boolean,
});
export type Layout = Schema.Schema.Type<typeof Layout>;

export const VisibleSurfaces = Schema.Struct({
  layout: Schema.optional(Layout),
  attention: Schema.Array(Schema.String),
  window: Schema.Struct({ width: Schema.Number, height: Schema.Number }),
  surfaces: Schema.Array(Surface),
  truncated: Schema.Number.annotate({ description: 'How many visible surfaces were left out by the limit.' }),
});
export type VisibleSurfaces = Schema.Schema.Type<typeof VisibleSurfaces>;

export type VisibleSurfacesQuery = {
  readonly limit?: number;
  /** Include surfaces whose element is outside the window or not mounted. */
  readonly includeHidden?: boolean;
};

export type ScreenshotQuery = {
  /** Id of a plank or surface, as `visibleSurfaces` reports it. */
  readonly id: string;
  /** Role of the surface, to pick one when several surfaces share the id. */
  readonly role?: string;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
};

export type Screenshot = {
  readonly id: string;
  readonly role?: string;
  readonly mediaType: 'image/png';
  /** Base64 without the data-URL prefix. */
  readonly data: string;
  readonly width: number;
  readonly height: number;
};

export interface Service {
  /** Reads app-graph nodes from `id` (the root by default), breadth first and bounded. */
  queryGraph(query: GraphQuery): Effect.Effect<GraphQueryResult, Failure>;
  /** The planks and surfaces currently on screen. */
  visibleSurfaces(query: VisibleSurfacesQuery): Effect.Effect<VisibleSurfaces, Failure>;
  /** Captures one visible surface's element as a PNG. */
  screenshot(query: ScreenshotQuery): Effect.Effect<Screenshot, Failure>;
}

/**
 * What the user is looking at in this app window. Only the browser host provides it, so an operation
 * that requires it runs in the user's app and never remotely, on EDGE or in a sandbox.
 */
export class ViewportService extends Context.Service<ViewportService, Service>()(
  '@dxos/plugin-viewport/ViewportService',
) {}
