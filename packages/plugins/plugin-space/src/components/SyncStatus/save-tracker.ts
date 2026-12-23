//
// Copyright 2024 DXOS.org
//

import { type CleanupFn } from '@dxos/async';
import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import { Context } from '@dxos/context';
import { type DatabaseSaveState, type EchoDatabase } from '@dxos/echo-client';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';

/** `failing` means a change could not be handed to the worker, so it exists only in this page. */
export type SaveState = 'saved' | 'saving' | 'failing';

/** Objects in a space with changes that are not on disk. */
export type UnsavedSpace = { spaceId: SpaceId; objects: number };

export const createClientSaveTracker = (client: Client, cb: (state: SaveState, unsaved: UnsavedSpace[]) => void) => {
  const CleanupFns: Record<SpaceId, CleanupFn> = {};
  const state: Record<SpaceId, SaveState> = {};
  const unsaved = new Map<SpaceId, number>();

  const install = (spaces: Space[]) => {
    for (const space of spaces) {
      if (state[space.id]) {
        continue;
      }

      state[space.id] = 'saved';
      CleanupFns[space.id] = createSpaceSaveTracker(space, (s, objects) => {
        state[space.id] = s;
        unsaved.set(space.id, objects);
        const states = Object.values(state);
        cb(
          states.includes('failing') ? 'failing' : states.includes('saving') ? 'saving' : 'saved',
          [...unsaved].flatMap(([spaceId, objects]) => (objects > 0 ? [{ spaceId, objects }] : [])),
        );
      });
    }
  };
  client.spaces.subscribe((spaces) => {
    install(spaces);
  });
  install(client.spaces.get());

  return () => {
    for (const unsubscribe of Object.values(CleanupFns)) {
      unsubscribe();
    }
  };
};

/** The part of a {@link Space} the save tracker reads. */
export type SaveTrackedSpace = {
  readonly db: Pick<EchoDatabase, 'saveStateChanged' | 'flush'>;
  waitUntilReady(): Promise<unknown>;
};

export const createSpaceSaveTracker = (
  space: SaveTrackedSpace,
  cb: (state: SaveState, unsaved: number) => void,
): CleanupFn => {
  const ctx = new Context();

  void space
    .waitUntilReady()
    .then(() => {
      if (ctx.disposed) {
        return;
      }

      let unsaved = 0;
      let failing = false;
      let lastFlushPromise: Promise<void> | undefined;
      const reportUnsaved = ({
        unsavedDocuments,
        pendingCreations,
        pendingFeedObjects,
        failing: sendFailing,
      }: DatabaseSaveState) => {
        unsaved = unsavedDocuments.length + pendingCreations + pendingFeedObjects;
        failing = sendFailing;
        if (failing) {
          lastFlushPromise = undefined;
          cb('failing', unsaved);
        } else if (unsaved > 0) {
          lastFlushPromise = undefined;
          cb('saving', unsaved);
        }
      };
      const confirmSavedAfterFlush = () => {
        if (failing || unsaved > 0) {
          return;
        }

        // Indexing is not saving: a lagging index must not read as changes failing to reach disk.
        const flushPromise = space.db.flush({ indexes: false });
        lastFlushPromise = flushPromise;
        void flushPromise.then(
          () => {
            if (lastFlushPromise === flushPromise) {
              cb('saved', 0);
            }
          },
          (error: unknown) => {
            // The failed write is logged where it failed; here it only means the space is not saved.
            log.verbose('space flush failed', { error });
            if (lastFlushPromise === flushPromise) {
              cb('failing', unsaved);
            }
          },
        );
      };
      space.db.saveStateChanged.on(ctx, reportUnsaved);
      space.db.saveStateChanged.debounce(500).on(ctx, confirmSavedAfterFlush);
    })
    .catch((err) => log.catch(err));

  return () => {
    void ctx.dispose();
  };
};
