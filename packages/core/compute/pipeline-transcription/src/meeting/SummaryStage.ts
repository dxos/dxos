//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Text } from '@dxos/schema';
import { Outline } from '@dxos/types';

export { SummaryError } from './errors.ts';
export { edit } from './summary-edit.ts';
export { rewrite } from './summary-rewrite.ts';
export { type SummaryOptions as Options } from './summary.ts';

/** The types a script that summarizes declares, since a deployed script's database knows only those it declares. */
export const TYPES = [Outline.Outline, Text.Text];
