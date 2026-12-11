//
// Copyright 2026 DXOS.org
//

import { Terms } from '@dxos/pipeline-support';

/** The Workers products the demo recognises. */
export const TOPICS: readonly Terms.Topic[] = [
  { name: 'Workers', aliases: ['Worker'] },
  { name: 'Durable Objects', aliases: ['Durable Object'] },
  { name: 'KV' },
  { name: 'Cron Triggers', aliases: ['Cron Trigger', 'cron'] },
  { name: 'Secrets', aliases: ['secret'] },
  { name: 'R2' },
  { name: 'D1' },
  { name: 'Queues', aliases: ['Queue'] },
  { name: 'Hyperdrive' },
  { name: 'Logpush' },
  { name: 'Wrangler' },
];

/** The names of the topics a text mentions, in the order of {@link TOPICS}. */
export const topicsOf = Terms.matcher(TOPICS);
