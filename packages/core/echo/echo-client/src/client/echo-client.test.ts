//
// Copyright 2025 DXOS.org
//

import { afterEach, describe, expect, test, vi } from 'vitest';

import { EntityId } from '@dxos/keys';

import { EchoTestBuilder } from '../testing/index.ts';

/** The fallback of the wait for a space-root link, `ROOT_LINK_WAIT_TIMEOUT`. */
const LINK_WAIT_TIMEOUT = 2_000;

describe('EchoClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // An index hit carries no document id when the host's result omits one, and a close settles the
  // wait with `undefined` — so the two match and the load must still stop.
  for (const documentId of ['some-other-document', undefined]) {
    test(`a wait for a space-root link settles when the database closes under it (documentId: ${documentId})`, async () => {
      await using builder = new EchoTestBuilder();
      await builder.open();
      const { peer, db } = await builder.createDatabase();

      // The fallback timer resolves the wait on its own, so only its cancellation shows that the close
      // is what settled it. Spied on, not faked: a `sleep` in flight never wakes once the clock is frozen,
      // and the teardown would wait on it.
      const armed = vi.spyOn(globalThis, 'setTimeout');
      const cleared = vi.spyOn(globalThis, 'clearTimeout');

      // An id the space root does not route anywhere parks the load on `_waitForObjectLink`.
      const pending = peer.client['_loadObjectFromDocument']({
        spaceId: db.spaceId,
        objectId: EntityId.random(),
        documentId,
      });
      // The load awaits the same trigger before arming the wait, so once this resolves it is armed.
      await db.opened.wait();
      const fallbackTimers = armed.mock.results.filter((_, index) => armed.mock.calls[index][1] === LINK_WAIT_TIMEOUT);
      expect(fallbackTimers).toHaveLength(1);

      await db.close();

      expect(cleared).toHaveBeenCalledWith(fallbackTimers[0].value);
      // Before the close was wired in, the wait's timer outlived the database and asserted on the
      // released space root handle instead.
      await expect(pending).resolves.toBeUndefined();
    });
  }
});
