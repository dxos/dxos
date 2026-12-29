//
// Copyright 2026 DXOS.org
//

import { type ClientFixture } from '../fixtures/index.ts';

/**
 * The client that owns a sender's address, by its domain. A rule and not a model, so nothing reads every client's
 * mail; a name or a claim in the text never routes a message.
 */
export const route = (
  email: string | undefined,
  clients: readonly Pick<ClientFixture, 'key' | 'domain'>[],
): ClientFixture['key'] | undefined => {
  const domain = email?.trim().toLowerCase().split('@').at(-1);
  return clients.find((client) => client.domain === domain)?.key;
};
