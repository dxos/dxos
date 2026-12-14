//
// Copyright 2022 DXOS.org
//

import type { ReadStreamOptions } from '@dxos/vendor-hypercore/hypercore';

/**
 * https://github.com/hypercore-protocol/hypercore/tree/v9.12.0#var-stream--feedcreatereadstreamoptions
 */
export const defaultReadStreamOptions: ReadStreamOptions = {
  start: 0,
  end: Infinity,
  snapshot: true,
  tail: false,
  live: false,
  timeout: 0,
  wait: true,
  batch: 1,
};
