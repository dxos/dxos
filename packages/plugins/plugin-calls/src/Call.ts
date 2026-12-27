//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Call } from './components/Call/Call.tsx';

/** The call's parts, for a host that composes its own view of a room: `Root` around `Grid`, with or without `Toolbar`. */
export const { Root, Viewport, Audio, Grid, Toolbar } = Call;

export { type CallRootProps as RootProps, type CallToolbarProps as ToolbarProps } from './components/Call/Call.tsx';
