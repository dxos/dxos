//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import * as CallsService from '@dxos/plugin-calls/CallsService';
import type * as MediaService from '@dxos/plugin-calls/MediaService';

import { MeetingActivity } from '#types';

import { type AutoStartOptions, autoStart } from './auto-start.ts';

type User = { id: string };

const idle: MediaService.MediaState = {
  connection: 'idle',
  audio: false,
  video: false,
  screenshare: false,
  speaking: false,
};

const setup = ({ enabled = true }: { enabled?: boolean } = {}) => {
  const registry = AtomRegistry.make();
  const state = Atom.make(idle).pipe(Atom.keepAlive);
  const presence = Atom.make<Record<string, MediaService.Presence>>({}).pipe(Atom.keepAlive);
  const activities = Atom.make<Atom.Type<AutoStartOptions['media']['activities']>>({}).pipe(Atom.keepAlive);
  const users = Atom.make<User[]>([{ id: 'me' }]).pipe(Atom.keepAlive);
  const started: string[] = [];
  const stop = autoStart({
    registry,
    calls: {
      roomIdAtom: Atom.make<string | undefined>('room'),
      selfAtom: Atom.make((get) => get(users).find(({ id }) => id === 'me')),
      usersAtom: users,
    },
    media: { state, presence, activities },
    enabled: () => enabled,
    start: (roomId) => started.push(roomId),
  });
  const setTranscription = (payload: MeetingActivity.TranscriptionPayload) =>
    registry.set(activities, { [MeetingActivity.TRANSCRIPTION_KEY]: payload });
  return {
    started,
    stop,
    setTranscription,
    join: () => registry.set(state, { ...idle, connection: 'joined', meetingId: CallsService.MeetingId.make('rtk-1') }),
    leave: () => {
      registry.set(state, idle);
      registry.set(presence, {});
      registry.set(activities, {});
    },
    openStore: () => registry.set(presence, { me: {} }),
    addUser: (id: string) => registry.set(users, [{ id: 'me' }, { id }]),
  };
};

describe('autoStart', () => {
  test('starts once for the first device in a call, when what the call shares is known', ({ expect }) => {
    const call = setup();
    call.join();
    expect(call.started).toEqual([]);
    call.openStore();
    expect(call.started).toEqual(['room']);
    call.addUser('bob');
    call.setTranscription({});
    expect(call.started).toEqual(['room']);
  });

  test('leaves a call alone that somebody transcribes or has stopped transcribing', ({ expect }) => {
    for (const payload of [{ device: 'bob' }, {}]) {
      const call = setup();
      call.addUser('bob');
      call.join();
      call.setTranscription(payload);
      call.openStore();
      expect(call.started).toEqual([]);
    }
  });

  test('starts again in the next call, and not after it is ended', ({ expect }) => {
    const call = setup();
    call.join();
    call.openStore();
    call.leave();
    call.join();
    call.openStore();
    expect(call.started).toEqual(['room', 'room']);
    call.leave();
    call.stop();
    call.join();
    call.openStore();
    expect(call.started).toHaveLength(2);
  });

  test('does nothing when the setting is off', ({ expect }) => {
    const call = setup({ enabled: false });
    call.join();
    call.openStore();
    expect(call.started).toEqual([]);
  });
});
