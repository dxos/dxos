//
// Copyright 2026 DXOS.org
//

import { useAtomSet } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { AiContext } from '@dxos/assistant';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import { useTestAccount } from '@dxos/plugin-client/testing';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as MeetingCapabilities from '@dxos/plugin-meeting/MeetingCapabilities';
import * as MeetingSession from '@dxos/plugin-meeting/MeetingSession';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { useClient } from '@dxos/react-client';
import { useIdentity } from '@dxos/react-client/halo';
import { Transcript } from '@dxos/types';

import { type DemoCall, type Scene, type SpeakerState } from './call.ts';
import { type Demo, type DemoArgs, HUB_URL, type ModelKind, isOnline } from './demo.ts';
import { makeRealCall } from './real-call.ts';
import { AGENT_NAME, type Job, MEETING_NAME, PEOPLE } from './script.ts';
import { makeSimulatedCall } from './simulated-call.ts';
import { loadTimeline } from './timeline.ts';

/** How often the transcript is read for Kai's reply, and how long the call waits for one. */
const REPLY_POLL = 500;
const REPLY_TIMEOUT: Record<ModelKind, number> = {
  scripted: 2 * 60 * 1_000,
  // The real model draws, reads and corrects its work over many turns.
  real: 10 * 60 * 1_000,
};

export type DemoStatus = 'seeding' | 'ready' | 'playing' | 'done' | 'failed';

export type DemoState = {
  status: DemoStatus;
  /** The seeded scene, once the story can be played. */
  scene?: Scene;
  /** Who is speaking while the call plays. */
  speaking: string;
  /** The call's fake speakers and where each one's process is. */
  speakers: readonly SpeakerState[];
  /** Plays the call; called from a click, which is what lets the browser play sound. */
  play: () => Promise<void>;
  /** What the control that plays the call is called, when the call names it. */
  playLabel?: string;
  /** The meeting the call plays in. */
  meetingName: string;
};

export type UseDemoOptions = DemoArgs & {
  /** Runs once the scene is seeded and before the story is ready, e.g. to open the meeting in a layout. */
  onScene?: (scene: Scene) => Promise<void>;
};

const sleep = (millis: number) => new Promise((resolve) => setTimeout(resolve, millis));

/** Kai's lines in the transcript, oldest first: the ones the meeting's reply operation wrote. */
const agentLines = async ({ space, feed }: Scene): Promise<Transcript.Line[]> => {
  const entries = await space.db.query(Query.select(Filter.type(Transcript.TranscriptEntry)).from(feed)).run();
  return Transcript.toLines(entries.map(({ content }) => content)).flatMap((line) =>
    line._tag === 'utterance' && line.speaker?.actor?.role === 'assistant' ? [line] : [],
  );
};

/**
 * Sets a demo's scene and plays its call: creates the space from the template, makes the meeting's agent session and
 * binds the story's skills to it, readies the call with the participant process listening, and on `play` delivers each
 * line on the timeline's clock and waits for Kai's replies. Every demo story runs through here, so they differ only in
 * their definition and in what they put on screen.
 */
export const useDemo = (demo: Demo, { call: kind, model, onScene }: UseDemoOptions): DemoState => {
  const client = useClient();
  const identity = useIdentity();
  const { invokePromise } = Hooks.useOperationInvoker();
  const registry = Hooks.useCapability(Capabilities.AtomRegistry);
  const manager = Hooks.useCapability(Capabilities.ProcessManager);
  const setMeetingSettings = useAtomSet(Hooks.useCapability(MeetingCapabilities.SettingsAtom));
  useEffect(() => {
    // Where the demo itself listens, so Start transcription reuses that listener rather than adding one on EDGE.
    setMeetingSettings((settings) => ({ ...settings, processHost: 'local' }));
  }, [setMeetingSettings]);
  // Contributed once the client is up, which can be after this first renders.
  const callManager = Hooks.useOptionalCapability(CallsCapabilities.Manager);
  const calls = Hooks.useOptionalCapability(CallsCapabilities.Calls);
  // EDGE's services admit account holders only; a story that is all fakes never reaches them.
  const account = useTestAccount(HUB_URL);
  const admitted = !isOnline({ call: kind, model }) || account === 'bound';
  const call = useMemo<DemoCall | undefined>(() => {
    if (!callManager || !calls) {
      return undefined;
    }
    if (demo.makeCall) {
      return demo.makeCall({ callManager, processManager: manager, calls, script: demo.script });
    }
    return kind === 'real'
      ? makeRealCall({ callManager, processManager: manager, calls, script: demo.script })
      : makeSimulatedCall({
          callManager,
          processManager: manager,
          script: demo.script,
          requireTracks: demo.requireTracks,
        });
  }, [kind, demo, callManager, calls, manager]);
  const [status, setStatus] = useState<DemoStatus>('seeding');
  const [scene, setScene] = useState<Scene>();
  const [speaking, setSpeaking] = useState('');
  const [speakers, setSpeakers] = useState<readonly SpeakerState[]>([]);
  // Guards against re-entry while the create is in flight across re-renders.
  const started = useRef(false);
  const abort = useRef<AbortController>(undefined);
  const loaded = useRef<() => void>(undefined);
  const closed = useRef(new WeakSet<DemoCall>());
  const sceneHandler = useRef(onScene);
  sceneHandler.current = onScene;

  useEffect(() => {
    if (!identity || !call || !admitted || started.current) {
      return;
    }
    started.current = true;
    void (async () => {
      try {
        const created = await invokePromise(SpaceOperation.Create, {
          template: demo.templateId,
          ...(demo.edgeReplication?.() ? { edgeReplication: true } : {}),
        });
        const space = created.data && client.spaces.get(created.data.id);
        if (!space) {
          throw created.error ?? new Error('The demo space was not created.');
        }
        await space.waitUntilReady();
        const [meeting] = await space.db
          .query(Filter.type(Meeting.Meeting, { name: demo.meetingName ?? MEETING_NAME }))
          .run();
        const transcript = await meeting.transcript.load();
        const feed = await transcript.feed.load();
        // The scripted model looks its objects up synchronously, which finds only loaded ones; no navtree holds them here.
        const everything = space.db.query(Filter.everything());
        loaded.current = everything.subscribe();
        await everything.run();
        // The demo's world is shared with the app that replaced this one, which has set its own space by now.
        if (closed.current.has(call)) {
          loaded.current?.();
          loaded.current = undefined;
          return;
        }
        demo.world.db = space.db;

        // The meeting's agent session, made now rather than on the first line that names Kai, so it has the tools the
        // call's requests need before one arrives. Its turns run in this tab, beside the participant process.
        const session = await EffectEx.runAndForwardErrors(
          (demo.session?.(meeting) ?? MeetingSession.ensureSession(meeting, { remote: false })).pipe(
            Effect.provide(Database.layer(space.db)),
          ),
        );
        const runtime = await EffectEx.runAndForwardErrors(
          Effect.context<Database.Service>().pipe(Effect.provide(Database.layer(space.db))),
        );
        await new AiContext.Binder({ feed: await session.feed.load(), runtime, registry }).use(async (binder) => {
          const bound = new Set(binder.getSkills().map((skill) => Obj.getMeta(skill).key));
          const missing = demo.skills.filter((key) => !bound.has(key));
          if (missing.length > 0) {
            await binder.bind({ skills: missing.map((key) => Ref.fromURI(Skill.registryURI(key))) });
          }
        });

        const { timeline, media } = await loadTimeline(demo.script, demo.name);
        if (!media && !call.live) {
          // Not a failure of the scene: each speaker says what it is missing.
          log.warn('the call has no tracks', { story: demo.name });
        }
        const scene: Scene = { space, meeting, feed, session, timeline, media };
        // The story can close the call while the scene is seeding; a call prepared after that would never be closed.
        if (closed.current.has(call)) {
          return;
        }
        await call.prepare(scene);
        if (closed.current.has(call)) {
          await call.close();
          return;
        }
        await sceneHandler.current?.(scene);
        setScene(scene);
        setStatus('ready');
      } catch (error) {
        log.error('product demo seeding failed', { error });
        setStatus('failed');
      }
    })();
  }, [admitted, call, client, demo, identity, invokePromise, registry]);

  /** Waits for Kai's `count`th line, and links what it made where the line mentions it. */
  const awaitReply = useCallback(
    async (scene: Scene, job: Job, count: number, signal: AbortSignal): Promise<Transcript.Line | undefined> => {
      const deadline = Date.now() + REPLY_TIMEOUT[model];
      let reply: Transcript.Line | undefined;
      while (!reply && !signal.aborted && Date.now() < deadline) {
        reply = (await agentLines(scene)).at(count - 1);
        if (!reply) {
          await sleep(REPLY_POLL);
        }
      }
      if (!reply) {
        return undefined;
      }

      const { space, feed } = scene;
      const made = demo.jobs.find(({ id }) => id === job)?.made?.({ db: space.db, world: demo.world });
      const quote = demo.script.replies[job]?.mention;
      const start = quote ? reply.text.indexOf(quote) : -1;
      if (made && quote && start >= 0) {
        // An annotation, as the Annotate nouns routine writes for the people and companies a line names.
        const annotation = Transcript.makeEntry({
          _tag: 'entity',
          utterance: reply.id,
          start,
          end: start + quote.length,
          quote,
          kind: 'proper-noun',
          reference: made,
        });
        await EffectEx.runAndForwardErrors(
          Feed.append(feed, [annotation]).pipe(Effect.provide(Database.layer(space.db))),
        );
      }
      return reply;
    },
    [demo, model],
  );

  const play = useCallback(async () => {
    if (!scene || !call) {
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    let replies = 0;
    setStatus('playing');
    try {
      // Called in the click, which is what lets the browser play sound.
      await call.start(scene).catch(async (error) => {
        // A start that failed part-way has the device, and the speakers that did join, in the call.
        await call.close();
        throw error;
      });
      if (call.live) {
        // No script to play: the call stays open until the story closes it.
        setSpeaking(call.live.status);
        return;
      }
      const joined = performance.now();
      /** Waits until the tracks reach `seconds`. */
      const until = (seconds: number) => sleep(Math.max(0, joined + seconds * 1_000 - performance.now()));
      for (const line of scene.timeline.lines) {
        await until(line.start);
        if (signal.aborted) {
          return;
        }
        if (line.speaker === 'kai') {
          setSpeaking(`${AGENT_NAME} is speaking`);
          // Kai's line reaches the transcript from its session rather than from transcription.
          const reply = line.job && (await awaitReply(scene, line.job, ++replies, signal));
          if (!reply) {
            throw new Error(`${AGENT_NAME} did not reply to the ${line.job} request.`);
          }
        } else {
          const speaker = PEOPLE[line.speaker];
          setSpeaking(`${speaker} is speaking`);
          await until(line.end);
          if (signal.aborted) {
            return;
          }
          // After the line is said: transcription delivers a segment once its sentence ends.
          call.said(line);
        }
        await until(line.end);
      }
      setSpeaking('');
      setStatus('done');
    } catch (error) {
      log.error('product demo failed', { error });
      setStatus('failed');
    }
  }, [scene, call, awaitReply]);

  useEffect(() => {
    if (!call) {
      return;
    }
    setSpeakers(call.speakers());
    return call.onSpeakers(setSpeakers);
  }, [call]);

  useEffect(() => {
    // Strict mode runs this cleanup and then the effect again over the same call, which is then still in use.
    call && closed.current.delete(call);
    return () => {
      abort.current?.abort();
      loaded.current?.();
      loaded.current = undefined;
      if (call) {
        closed.current.add(call);
        void call.close();
      }
    };
  }, [call]);

  return {
    status,
    scene,
    speaking,
    speakers,
    play,
    playLabel: call?.live?.join,
    meetingName: demo.meetingName ?? MEETING_NAME,
  };
};
