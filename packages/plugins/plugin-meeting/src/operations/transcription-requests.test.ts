//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { TranscriptionRequests } from './transcription-requests.ts';

const setup = () => {
  const registry = Registry.make();
  const joinedAtom = Atom.make(true);
  const roomIdAtom = Atom.make<string | undefined>('room-1');
  const stoppedAtom = Atom.make(false).pipe(Atom.keepAlive);
  return {
    registry,
    session: { joinedAtom, roomIdAtom, stoppedAtom },
    stoppedAtom,
    joinedAtom,
    roomIdAtom,
    requests: new TranscriptionRequests(),
  };
};

describe('TranscriptionRequests', () => {
  test('a request is current while the call stays in its room', ({ expect }) => {
    const { registry, session, requests } = setup();
    const request = requests.begin(registry, session, 'room-1');
    expect(request.current()).toBe(true);
    request.dispose();
  });

  test('a later request for the room supersedes a pending one', ({ expect }) => {
    const { registry, session, requests } = setup();
    const start = requests.begin(registry, session, 'room-1');
    const stop = requests.begin(registry, session, 'room-1');
    expect(start.current()).toBe(false);
    expect(stop.current()).toBe(true);
    stop.dispose();
    expect(start.current()).toBe(false);
    start.dispose();
  });

  test('leaving and rejoining the same room makes a pending request stale', ({ expect }) => {
    const { registry, session, requests, joinedAtom } = setup();
    const request = requests.begin(registry, session, 'room-1');
    registry.set(joinedAtom, false);
    registry.set(joinedAtom, true);
    expect(request.current()).toBe(false);
    request.dispose();
  });

  test('switching rooms makes a pending request stale', ({ expect }) => {
    const { registry, session, requests, roomIdAtom } = setup();
    const request = requests.begin(registry, session, 'room-1');
    registry.set(roomIdAtom, 'room-2');
    expect(request.current()).toBe(false);
    request.dispose();
  });

  test('a stop on another device makes a pending request stale, even once transcription is started again', ({
    expect,
  }) => {
    const { registry, session, requests, stoppedAtom } = setup();
    const request = requests.begin(registry, session, 'room-1');
    registry.set(stoppedAtom, true);
    expect(request.current()).toBe(false);
    expect(request.stopped()).toBe(true);
    registry.set(stoppedAtom, false);
    expect(request.current()).toBe(false);
    expect(request.stopped()).toBe(false);
    request.dispose();
  });

  test('a request made after a stop is current', ({ expect }) => {
    const { registry, session, requests, stoppedAtom } = setup();
    registry.set(stoppedAtom, true);
    const request = requests.begin(registry, session, 'room-1');
    expect(request.current()).toBe(true);
    request.dispose();
  });

  test('a request for a room the call is not in is never current', ({ expect }) => {
    const { registry, session, requests } = setup();
    const request = requests.begin(registry, session, 'room-2');
    expect(request.current()).toBe(false);
    request.dispose();
  });
});
