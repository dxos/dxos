//
// Copyright 2026 DXOS.org
//

import { DXN } from '@dxos/keys';

import { CallsNamespace } from './namespace.ts';

/** The dialog that asks for a display name before a join. */
export const DISPLAY_NAME_DIALOG = DXN.make(`${CallsNamespace.key}.displayNameDialog`);
