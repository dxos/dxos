//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

export {
  type EdgeEnvironment as Environment,
  EDGE_ENVIRONMENTS as Environments,
  getEdgeEnvironment as get,
  edgeServices as services,
  setEdgeEnvironment as set,
  defaultEdgeEnvironment as setDefault,
} from './internal/story-edge.ts';
export { EdgeToolbar as Toolbar } from './internal/story-edge-toolbar.tsx';
