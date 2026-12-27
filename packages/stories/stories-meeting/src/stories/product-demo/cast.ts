//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';

import type * as Process from '@dxos/compute/Process';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';

import { type Scene, type SpeakerState, type SpeakerStatus } from './call.ts';
import * as FakeSpeakerProcess from './FakeSpeakerProcess.ts';
import { type Script, speakersOf } from './script.ts';

/** How long a speaker may take to enter the call before the start fails, and to leave it before the cast goes on. */
const JOIN_TIMEOUT = 45_000;
const JOIN_TIMED_OUT = 'did not join in time';
const LEAVE_TIMEOUT = 5_000;

/** What a speaker with no track says about itself. */
export const NO_TRACK = 'No track: run autocue/product-demo-tracks.mjs for this story.';
export const SILENT = `${NO_TRACK} The speaker is silent and its lines come from the script.`;

export type CastOptions = {
  processManager: Process.Manager;
  /** The call's script, which says who speaks. */
  script: Pick<Script, 'speakers'>;
  /** The call the speakers enter. */
  stage: FakeSpeakerProcess.Stage;
  /** A speaker with no track either cannot be played at all, or runs with no picture or sound. */
  withoutTrack: 'failed' | 'silent';
};

/** The call's fake speakers: one process each in the page's process manager, and where each one is. */
export type Cast = {
  /** Every speaker of the script, in its order. */
  speakers(): readonly SpeakerState[];
  /** Calls `listener` with the speakers whenever one changes; returns what stops it. */
  subscribe(listener: (speakers: readonly SpeakerState[]) => void): () => void;
  /** Spawns a process for each speaker that can be played. */
  prepare(scene: Scene): Promise<void>;
  /** Has every speaker enter the call, paused; resolves once each is in or has failed. */
  join(scene: Scene): Promise<void>;
  /** Starts every speaker's track on one cue, so the conversation keeps its timing. */
  play(scene: Scene): Promise<void>;
  /** Has every speaker leave and ends its process. */
  close(): Promise<void>;
};

type Member = {
  state: SpeakerState;
  process?: Process.Process<FakeSpeakerProcess.Input, FakeSpeakerProcess.Output>;
};

const settled = (status: SpeakerStatus) => status === 'live' || status === 'speaking' || gone(status);
const gone = (status: SpeakerStatus) => status === 'left' || status === 'failed';

export const makeCast = ({ processManager, script, stage, withoutTrack }: CastOptions): Cast => {
  const definition = FakeSpeakerProcess.make(stage);
  const members = new Map<string, Member>(
    speakersOf(script).map(([id, name]) => [id, { state: { id, name, status: 'idle' } }]),
  );
  const listeners = new Set<(speakers: readonly SpeakerState[]) => void>();
  const speakers = () => [...members.values()].map(({ state }) => state);

  const update = (id: string, change: Partial<SpeakerState>) => {
    const member = members.get(id);
    if (member) {
      member.state = { ...member.state, ...change };
      const current = speakers();
      listeners.forEach((listener) => listener(current));
    }
  };

  /** Resolves true once the speaker's status passes `test`, false when `timeout` goes by first. */
  const until = (id: string, test: (status: SpeakerStatus) => boolean, timeout: number) =>
    new Promise<boolean>((resolve) => {
      const done = (passed: boolean) => {
        clearTimeout(timer);
        listeners.delete(check);
        resolve(passed);
      };
      const check = () => {
        const status = members.get(id)?.state.status;
        if (!status || test(status)) {
          done(true);
        }
      };
      const timer = setTimeout(() => done(false), timeout);
      listeners.add(check);
      check();
    });

  const submit = (member: Member, input: FakeSpeakerProcess.Input) =>
    member.process && !gone(member.state.status)
      ? EffectEx.runAndForwardErrors(member.process.submitInput(input))
      : Promise.resolve();

  return {
    speakers,

    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    prepare: async ({ meeting, media }) => {
      await Promise.all(
        [...members.entries()].map(async ([id, member]) => {
          if (!media && withoutTrack === 'failed') {
            update(id, { status: 'failed', detail: NO_TRACK });
            return;
          }
          const process = await EffectEx.runAndForwardErrors(
            processManager.spawn(definition, {
              name: `Fake speaker: ${member.state.name}`,
              target: Obj.getURI(meeting),
              // Detached: the speaker is the call's, not whatever spawned it.
              parentProcessId: undefined,
              // In the page, where its track's player is.
              location: { kind: 'local' },
            }),
          );
          member.process = process;
          update(id, { processId: process.pid, detail: media ? undefined : SILENT });
          // The stream ends with the process.
          void EffectEx.runAndForwardErrors(
            process
              .subscribeOutputs()
              .pipe(
                Stream.runForEach(({ status, detail }) =>
                  Effect.sync(() => update(id, detail === undefined ? { status } : { status, detail })),
                ),
              ),
          ).catch((error) => log.warn('fake speaker status lost', { id, error }));
        }),
      );
    },

    join: async ({ meeting, media }) => {
      const roomId = Obj.getURI(meeting);
      await Promise.all(
        [...members.entries()].map(async ([id, member]) => {
          const speaker = { roomId, id, name: member.state.name, ...(media ? { src: `${media}/${id}.webm` } : {}) };
          await submit(member, { _tag: 'join', speaker });
          if (member.process && !(await until(id, settled, JOIN_TIMEOUT))) {
            // A speaker still joining would drop its cue to play and sit in the call silent.
            await submit(member, { _tag: 'stop' }).catch((error) =>
              log.warn('fake speaker not stopped', { id, error }),
            );
            update(id, { status: 'failed', detail: JOIN_TIMED_OUT });
            throw new Error(`${member.state.name} did not join the call within ${JOIN_TIMEOUT / 1000} s`);
          }
        }),
      );
    },

    play: async ({ timeline }) => {
      await Promise.all(
        [...members.entries()].map(([id, member]) =>
          submit(member, {
            _tag: 'play',
            part: {
              lines: timeline.lines.filter((line) => line.speaker === id).map(({ start, end }) => ({ start, end })),
              duration: timeline.duration,
            },
          }),
        ),
      );
    },

    close: async () => {
      await Promise.all(
        [...members.entries()].map(async ([id, member]) => {
          if (!member.process || gone(member.state.status)) {
            return;
          }
          await submit(member, { _tag: 'stop' }).catch((error) => log.warn('fake speaker not stopped', { id, error }));
          await until(id, gone, LEAVE_TIMEOUT);
        }),
      );
    },
  };
};
