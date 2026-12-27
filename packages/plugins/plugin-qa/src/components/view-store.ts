//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as KvsStore from '@dxos/effect/KvsStore';
import { TestKind } from '@dxos/qa';

import { AXES, type DashboardView, DEFAULT_VIEW } from '#model';

import { CHARTED, type Charted } from './TestDetail/change.ts';

/** How this viewer last looked at results, in this browser: one for every page, so that a choice holds on the next. */
export const savedView = KvsStore.make({
  key: 'org.dxos.plugin.qa.view',
  schema: Schema.Struct({
    axis: Schema.Literals(AXES),
    measure: Schema.String,
    kind: Schema.optional(TestKind),
    onlyTroubled: Schema.Boolean,
    // Absent from what was stored before there was a choice, which must not cost the reader the others.
    groupByDay: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(DEFAULT_VIEW.groupByDay))),
    onlyMain: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(DEFAULT_VIEW.onlyMain))),
  }),
  defaultValue: (): DashboardView => DEFAULT_VIEW,
});

/** What the chart of a test shows. */
export const savedChart = KvsStore.make({
  key: 'org.dxos.plugin.qa.chart',
  schema: Schema.Struct({ measure: Schema.Literals(CHARTED) }),
  defaultValue: (): { readonly measure: Charted } => ({ measure: 'durationMs' }),
});
