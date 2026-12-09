//
// Copyright 2026 DXOS.org
//

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';

import { FinanceSpace } from '../samples/index.ts';

export default [FinanceSpace.makeTemplate()] satisfies ReadonlyArray<AppCapabilities.SpaceTemplate>;
