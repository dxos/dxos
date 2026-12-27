//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { ViewState } from '@dxos/react-ui-attention/types';

// Kept out of `RoutineArticle.tsx`: react-refresh only fast-refreshes a module whose exports are all components.

/**
 * Overview is the routine's form; Pipeline is a pipeline's stage chain; Items is how each item went through it; Script
 * is the script its action runs.
 */
export const RoutineTab = Schema.Literals(['overview', 'pipeline', 'items', 'script']);
export type RoutineTab = Schema.Schema.Type<typeof RoutineTab>;

const RoutineViewStateSchema = Schema.Struct({
  tab: RoutineTab,
});

export type RoutineViewState = Schema.Schema.Type<typeof RoutineViewStateSchema>;

/** This viewer's tab on each routine (localStorage), keyed by the routine's URI. */
export const routineViewAspect = ViewState.define<RoutineViewState>({
  key: 'org.dxos.plugin.routine.routine',
  backend: 'local',
  schema: RoutineViewStateSchema,
  defaultValue: () => ({ tab: 'overview' }),
});
