//
// Copyright 2026 DXOS.org
//

import { WorkerEntrypoint } from 'cloudflare:workers';

import type * as Service from '@dxos/service-framework/Service';

import type { TextStats } from '../../src/contract.ts';

/** Cloudflare syntax only: the type import is erased, so the module imports nothing from DXOS at run time. */
export class TextStatsEntrypoint extends WorkerEntrypoint implements Service.Native<typeof TextStats> {
  count({ text }: { text: string }) {
    if (text.length > 10_000) {
      throw new Error('The text is too long.');
    }
    return { words: text.split(/\s+/).filter(Boolean).length, characters: text.length, by: 'worker' };
  }
}

export default {
  fetch: () => new Response('Called through TextStatsEntrypoint.', { status: 404 }),
};
