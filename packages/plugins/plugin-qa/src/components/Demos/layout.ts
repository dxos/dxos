//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as KvsStore from '@dxos/effect/KvsStore';

export const DemosLayout = Schema.Literals(['cards', 'list']);
export type DemosLayout = Schema.Schema.Type<typeof DemosLayout>;

/** How this viewer last looked at the demos, in this browser. */
export const savedDemosLayout = KvsStore.make({
  key: 'org.dxos.plugin.qa.demos-layout',
  schema: Schema.Struct({ layout: DemosLayout }),
  defaultValue: (): { readonly layout: DemosLayout } => ({ layout: 'cards' }),
});
