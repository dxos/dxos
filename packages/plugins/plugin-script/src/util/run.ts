//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import type * as Script from '@dxos/compute/Script';
import { DXN, Ref } from '@dxos/echo';

/** Key every just-in-time run of a `Script` object is spawned under. */
export const RUN_SCRIPT_KEY = DXN.make('org.dxos.operation.script.run');

/**
 * The script operation that runs `script` once, read from the object at call time: what runs is the
 * text as it stands, not a deployed build of it.
 */
export const scriptOperation = (script: Script.Script) =>
  Operation.makeScript({
    meta: { key: RUN_SCRIPT_KEY, name: script.name ?? 'Script' },
    source: Operation.scriptRef(Ref.make(script)),
  });
