//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

/** The call state a transcription request is bound to. */
export type CallSession = {
  readonly joinedAtom: Atom.Atom<boolean>;
  readonly roomIdAtom: Atom.Atom<string | undefined>;
};

/** One request in flight; `current` turns false for good once the request is superseded. */
export type TranscriptionRequest = {
  readonly current: () => boolean;
  readonly dispose: () => void;
};

/**
 * Orders transcription requests per room, so a request that waits (a meeting lookup or creation) can tell, before it
 * writes, whether it still speaks for the call. A request goes stale when a later request for the room starts, or
 * when the call leaves or changes room after it began, even if the call rejoins the same room before it resumes.
 */
export class TranscriptionRequests {
  readonly #latest = new Map<string, number>();
  #next = 0;

  begin(registry: Registry.AtomRegistry, session: CallSession, roomId: string): TranscriptionRequest {
    const id = ++this.#next;
    this.#latest.set(roomId, id);
    let left = !(registry.get(session.joinedAtom) && registry.get(session.roomIdAtom) === roomId);
    const unsubscribeJoined = registry.subscribe(session.joinedAtom, (joined) => {
      left ||= !joined;
    });
    const unsubscribeRoom = registry.subscribe(session.roomIdAtom, (current) => {
      left ||= current !== roomId;
    });
    return {
      current: () => !left && this.#latest.get(roomId) === id,
      dispose: () => {
        unsubscribeJoined();
        unsubscribeRoom();
        if (this.#latest.get(roomId) === id) {
          this.#latest.delete(roomId);
        }
      },
    };
  }
}
