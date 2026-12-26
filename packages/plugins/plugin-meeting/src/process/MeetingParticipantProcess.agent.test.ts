//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import type * as Cause from 'effect/Cause';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Queue from 'effect/Queue';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Stream from 'effect/Stream';
import * as TestClock from 'effect/testing/TestClock';
import { expect } from 'vitest';

import { TrajectoryStore } from '@dxos/assistant';
import {
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import type * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { IdentityDid } from '@dxos/keys';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { Text } from '@dxos/schema';
import { type Transcript } from '@dxos/types';

import { Meeting } from '#types';

import * as Addressing from './Addressing.ts';
import * as MeetingParticipantProcess from './MeetingParticipantProcess.ts';
import * as MeetingSession from './MeetingSession.ts';
import * as ParticipantControl from './ParticipantControl.ts';

const RTK_MEETING = CallsService.MeetingId.make('rtk-meeting');
const ALICE = IdentityDid.random();
const BOB = IdentityDid.random();

type Events = Queue.Queue<CallsService.TranscriptEvent, Service.Failure | Cause.Done>;

const fakeCalls = (events: Events): CallsService.Client => ({
  joinRoom: () => Effect.die('unused'),
  findMeeting: () => Effect.die('unused'),
  participants: () => Effect.die('unused'),
  transcript: () => Stream.fromQueue(events),
});

/** Takes one line per pull and reports each pull's count, so pull `n + 1` means the process has handled `n` lines. */
const countedTranscript = (events: Events, onPull: (pulls: number) => void) => {
  let pulls = 0;
  return Stream.fromEffectRepeat(
    Effect.suspend(() => {
      onPull(++pulls);
      return Queue.take(events);
    }),
  );
};

/** What the process handed to the agent: the session it opened and the prompt it submitted there. */
type Handoff = {
  session: Agent.Session;
  prompt: Agent.Event['content'];
  options?: Pick<Agent.Event, 'sender' | 'annotations'>;
};

/** An `Agent.Service` that records each handoff and resolves `next` on each. */
const fakeAgent = (handoffs: Handoff[], next: { current: Deferred.Deferred<void> }): Agent.ServiceApi => {
  const unused = () => Effect.die('unused');
  return {
    open: () => Effect.void,
    hydrate: unused,
    sendEvent: ({ content, target, sender, annotations }) =>
      Effect.gen(function* () {
        if (target.kind !== 'session') {
          return yield* Effect.die('unused');
        }
        handoffs.push({ session: target.session, prompt: content, options: { sender, annotations } });
        yield* Deferred.succeed(next.current, undefined);
        return { sessions: [target.session] };
      }),
    running: unused,
    waitForCompletion: unused,
    terminate: unused,
    subscribeEphemeral: () => Stream.die('unused'),
    delegate: unused,
  };
};

const TYPES = [
  Agent.Agent,
  Instructions.Instructions,
  Meeting.Meeting,
  Transcript.Transcript,
  Feed.Feed,
  Transcript.TranscriptEntry,
  Text.Text,
  Agent.Session,
  Skill.Skill,
  ...TrajectoryStore.types,
];

const makeLayer = (calls: CallsService.Client, agent?: Agent.ServiceApi) =>
  ProcessOperationInvoker.layer.pipe(
    Layer.provideMerge(UnifiedProcessManager.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provide(
      agent
        ? ServiceBroker.layerRequirements(Database.Service, CallsService.Contract, Agent.Service).pipe(
            Layer.provide(Layer.succeed(Agent.Service, agent)),
          )
        : ServiceBroker.layerRequirements(Database.Service, CallsService.Contract),
    ),
    Layer.provideMerge(TestDatabaseLayer({ types: TYPES })),
    Layer.provide(Layer.succeed(CallsService.Contract, calls)),
    Layer.provide(KeyValueStore.layerMemory),
    Layer.provideMerge(OperationHandlerSet.provide(OperationHandlerSet.empty)),
    Layer.provideMerge(Registry.layer),
    Layer.provide(Trace.layerNoop),
  );

const createMeeting = Effect.gen(function* () {
  const feed = yield* Database.add(Feed.make());
  const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
  const meeting = yield* Database.add(
    Obj.make(Meeting.Meeting, {
      name: 'Standup',
      participants: [],
      transcript: Ref.make(transcript),
      notes: Ref.make(yield* Database.add(Text.make({ content: '' }))),
      summary: Ref.make(yield* Database.add(Text.make({ content: '' }))),
    }),
  );
  yield* Database.flush();
  return { meeting, feed };
});

/** An `Agent` in the meeting's space, as plugin-agent makes one: named, with its instructions. */
const createAgent = Effect.fnUntraced(function* (name: string, enabled?: boolean) {
  const instructions = yield* Database.add(Instructions.make({ text: `You are ${name}.` }));
  const agent = yield* Database.add(
    Obj.make(Agent.Agent, {
      name,
      instructions: Ref.make(instructions),
      ...(enabled !== undefined ? { enabled } : {}),
    }),
  );
  yield* Database.flush();
  return agent;
});

const spawn = Effect.fnUntraced(function* (meeting: Meeting.Meeting, options?: MeetingParticipantProcess.Options) {
  const manager = yield* ProcessManager.Service;
  const handle = yield* manager.spawn(MeetingParticipantProcess.make({ alarmDelayMs: 0, ...options }), {
    target: Obj.getURI(meeting),
  });
  yield* handle.submitInput({ _tag: 'listen', meetingId: RTK_MEETING });
  return handle;
});

/** Resolves when the process reaches a terminal state, without polling. */
const untilEnded = Effect.fnUntraced(function* (handle: Process.Process) {
  const ended = yield* Deferred.make<void>();
  const registry = yield* Registry.AtomRegistry;
  const check = () => handle.status.exit._tag === 'Some' && Deferred.doneUnsafe(ended, Effect.void);
  const unsubscribe = registry.subscribe(handle.statusAtom, check, { immediate: true });
  yield* Deferred.await(ended).pipe(Effect.timeout('5 seconds'), Effect.ensuring(Effect.sync(unsubscribe)));
  return handle.status.exit;
});

/** Whether the process ended, and ended in success. */
const succeeded = (exit: Option.Option<Exit.Exit<unknown, unknown>>) =>
  Option.isSome(exit) && Exit.isSuccess(exit.value);

const line = (speaker: string, text: string, second: number): CallsService.SpeakerSegment => ({
  speaker,
  text,
  started: `2026-12-10T10:00:${String(second).padStart(2, '0')}Z`,
});

const textOf = (prompt: Handoff['prompt']) =>
  typeof prompt === 'string' ? [prompt] : prompt.map((block) => (block._tag === 'text' ? block.text : ''));

describe('MeetingParticipantProcess and the agent', () => {
  it.live('a window ends only after a hand-off started during its drain is delivered', () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      let subscriptions = 0;
      const nextWindow = yield* Deferred.make<void>();
      const fourIngested = yield* Deferred.make<void>();
      const calls: CallsService.Client = {
        ...fakeCalls(events),
        transcript: () =>
          Stream.suspend(() => {
            subscriptions++;
            if (subscriptions === 2) {
              Deferred.doneUnsafe(nextWindow, Effect.void);
            }
            return countedTranscript(events, (pulls) => pulls === 5 && Deferred.doneUnsafe(fourIngested, Effect.void));
          }),
      };
      // Each hand-off waits on its own gate, so the test decides when it is delivered.
      const gates = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
      const entered = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
      const delivered: string[] = [];
      const handoffs: Handoff[] = [];
      const agent: Agent.ServiceApi = {
        ...fakeAgent(handoffs, { current: yield* Deferred.make<void>() }),
        sendEvent: ({ content: prompt, target }) =>
          Effect.gen(function* () {
            if (target.kind !== 'session') {
              return yield* Effect.die('unused');
            }
            const index = handoffs.length;
            handoffs.push({ session: target.session, prompt });
            yield* Deferred.succeed(entered[index], undefined);
            yield* Deferred.await(gates[index]);
            delivered.push(textOf(prompt).at(-1) ?? '');
            return { sessions: [target.session] };
          }),
      };
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const handle = yield* spawn(meeting, { listenWindowMs: 400 });
        yield* Queue.offerAll(events, [line(ALICE, 'Kai, first?', 0), line(BOB, 'Hm.', 1)]);
        yield* Deferred.await(entered[0]).pipe(Effect.timeout('5 seconds'));
        // Past the window's end: it is draining, waiting on the first hand-off, while the stream still listens.
        yield* Effect.sleep('600 millis');
        yield* Queue.offerAll(events, [line(BOB, 'Kai, second?', 2), line(ALICE, 'Ok.', 3)]);
        // Alice's line ended Bob's turn, so its hand-off has started before the first one is released.
        yield* Deferred.await(fourIngested).pipe(Effect.timeout('5 seconds'));
        yield* Deferred.succeed(gates[0], undefined);
        yield* Deferred.await(entered[1]).pipe(Effect.timeout('5 seconds'));
        yield* Effect.sleep('300 millis');
        // The second hand-off is still running, so the window has not ended and no next window listens yet.
        expect(subscriptions).toBe(1);
        yield* Deferred.succeed(gates[1], undefined);
        yield* Deferred.await(nextWindow).pipe(Effect.timeout('5 seconds'));
        yield* handle.submitInput({ _tag: 'stop' });
        expect(succeeded(yield* untilEnded(handle))).toBe(true);
        expect(delivered).toEqual(['Kai, first?', 'Kai, second?']);
      }).pipe(Effect.provide(makeLayer(calls, agent)));
    }),
  );

  it.live("hands a line that names Kai to the meeting's agent session, with where it came from", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      const handoffs: Handoff[] = [];
      const next = { current: yield* Deferred.make<void>() };
      yield* Effect.gen(function* () {
        const { meeting, feed } = yield* createMeeting;
        const handle = yield* spawn(meeting);
        yield* Queue.offerAll(events, [
          line(BOB, 'Morning all.', 0),
          line(ALICE, 'Kai, what time is it?', 1),
          // Another speaker ends Alice's turn, so it is handed over without waiting for her quiet.
          line(BOB, 'Good question.', 2),
        ]);
        yield* Deferred.await(next.current).pipe(Effect.timeout('5 seconds'));
        yield* Queue.end(events);
        expect(succeeded(yield* untilEnded(handle))).toBe(true);

        expect(handoffs).toHaveLength(1);
        const [{ session, prompt, options }] = handoffs;
        expect(Obj.getKeys(session, MeetingSession.SESSION_KEY_SOURCE).map((key) => key.id)).toEqual([meeting.id]);
        expect(Obj.getParent(session)?.id).toBe(meeting.id);
        expect(Agent.sessionLocation(session)).toBe('edge');
        const texts = textOf(prompt);
        expect(texts[0]).toMatch(/^\[meeting Standup; you are Kai; meeting echo:.*; call rtk-meeting; line \w+; from/);
        expect(texts.slice(1)).toEqual([`Recent lines in Standup:\n[${BOB}]: Morning all.`, 'Kai, what time is it?']);
        expect(options?.sender).toEqual({ identityDid: ALICE });
        expect(
          Option.getOrUndefined(
            Annotation.getDictionary(options?.annotations ?? {}, Addressing.PromptSourceAnnotation),
          ),
        ).toMatchObject({ meeting: Obj.getURI(meeting), call: 'rtk-meeting', speaker: ALICE, addressed: 'named' });

        // The lines are transcribed whatever the agent does with them.
        const entries = yield* Feed.query(feed, Filter.type(Transcript.TranscriptEntry)).run;
        expect(entries.map(({ content }) => content)).toMatchObject([
          { _tag: 'utterance', text: 'Morning all.' },
          { _tag: 'utterance', text: 'Kai, what time is it?' },
          { _tag: 'utterance', text: 'Good question.' },
        ]);
      }).pipe(Effect.provide(makeLayer(fakeCalls(events), fakeAgent(handoffs, next))));
    }),
  );

  // The TestClock holds the quiet timer until both lines are handled, however long their ingestion takes.
  it.effect("a speaker's quiet hands over the turn, with the lines that followed the name", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      const twoIngested = yield* Deferred.make<void>();
      const calls: CallsService.Client = {
        ...fakeCalls(events),
        transcript: () =>
          countedTranscript(events, (pulls) => pulls === 3 && Deferred.doneUnsafe(twoIngested, Effect.void)),
      };
      const handoffs: Handoff[] = [];
      const next = { current: yield* Deferred.make<void>() };
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const handle = yield* spawn(meeting, { quietMs: 50 });
        yield* Queue.offerAll(events, [line(ALICE, 'Kai,', 0), line(ALICE, 'what is two plus two?', 1)]);
        yield* Deferred.await(twoIngested);
        expect(handoffs).toEqual([]);
        yield* TestClock.adjust('50 millis');
        yield* Deferred.await(next.current);
        expect(textOf(handoffs[0].prompt).at(-1)).toBe('Kai, what is two plus two?');
        yield* handle.submitInput({ _tag: 'stop' });
        // The listening alarm notices the stop on its next poll.
        yield* TestClock.adjust('1 second');
        expect(succeeded(yield* untilEnded(handle))).toBe(true);
        expect(handoffs).toHaveLength(1);
      }).pipe(Effect.provide(makeLayer(calls, fakeAgent(handoffs, next))));
    }),
  );

  it.live('marks the session to run where the participant process runs', () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      const handoffs: Handoff[] = [];
      const next = { current: yield* Deferred.make<void>() };
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        yield* ParticipantControl.start(yield* Process.ManagerService, {
          roomId: 'local-room',
          meeting,
          meetingId: RTK_MEETING,
          location: 'local',
        });
        yield* Queue.offerAll(events, [line(ALICE, 'Kai, are you local?', 0), line(BOB, 'Hm.', 1)]);
        yield* Deferred.await(next.current).pipe(Effect.timeout('5 seconds'));
        expect(handoffs[0].session.remote).toBe(false);
        yield* ParticipantControl.stop(yield* Process.ManagerService, { roomId: 'local-room', meeting });
      }).pipe(Effect.provide(makeLayer(fakeCalls(events), fakeAgent(handoffs, next))));
    }),
  );

  it.live('fills in an unset remote flag on an existing session and keeps one a reader set', () =>
    Effect.gen(function* () {
      const { meeting } = yield* createMeeting;
      const session = yield* MeetingSession.ensureSession(meeting);
      expect(session.remote).toBe(true);
      Obj.update(session, (session) => {
        session.remote = undefined;
      });
      expect((yield* MeetingSession.ensureSession(meeting)).remote).toBe(true);
      Obj.update(session, (session) => {
        session.remote = false;
      });
      expect((yield* MeetingSession.ensureSession(meeting)).remote).toBe(false);
    }).pipe(Effect.provide(TestDatabaseLayer({ types: TYPES }))),
  );

  it.live("reuses the meeting's one session across turns", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      const handoffs: Handoff[] = [];
      const next = { current: yield* Deferred.make<void>() };
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const handle = yield* spawn(meeting);
        yield* Queue.offerAll(events, [line(ALICE, 'Kai, first question.', 0), line(BOB, 'Hmm.', 1)]);
        yield* Deferred.await(next.current).pipe(Effect.timeout('5 seconds'));
        next.current = yield* Deferred.make<void>();
        yield* Queue.offerAll(events, [line(BOB, 'Kai, second question.', 2), line(ALICE, 'Right.', 3)]);
        yield* Deferred.await(next.current).pipe(Effect.timeout('5 seconds'));
        yield* Queue.end(events);
        expect(succeeded(yield* untilEnded(handle))).toBe(true);

        expect(handoffs.map(({ session }) => session.id)).toEqual([handoffs[0].session.id, handoffs[0].session.id]);
        const sessions = yield* Database.query(Filter.type(Agent.Session)).run;
        expect(sessions).toHaveLength(1);
      }).pipe(Effect.provide(makeLayer(fakeCalls(events), fakeAgent(handoffs, next))));
    }),
  );

  it.live("the agent's own lines never reach its session", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      const handoffs: Handoff[] = [];
      const next = { current: yield* Deferred.make<void>() };
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const handle = yield* spawn(meeting);
        yield* Queue.offerAll(events, [
          line(`${Addressing.AGENT_PARTICIPANT_PREFIX}1`, 'Kai here: it is ten.', 0),
          line(Addressing.AGENT_NAME, 'Kai again.', 1),
        ]);
        yield* Queue.end(events);
        // The stream's end hands off any open turn before the process ends, so none was ever opened.
        expect(succeeded(yield* untilEnded(handle))).toBe(true);
        expect(handoffs).toEqual([]);
      }).pipe(Effect.provide(makeLayer(fakeCalls(events), fakeAgent(handoffs, next))));
    }),
  );

  it.live('without an agent on the host, a line that names Kai is only transcribed', () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
      yield* Effect.gen(function* () {
        const { meeting, feed } = yield* createMeeting;
        const handle = yield* spawn(meeting);
        yield* Queue.offerAll(events, [line(ALICE, 'Kai, are you there?', 0)]);
        yield* Queue.end(events);
        const exit = yield* untilEnded(handle);
        expect(exit._tag === 'Some' && exit.value._tag).toBe('Success');
        expect(yield* Feed.query(feed, Filter.type(Transcript.TranscriptEntry)).run).toHaveLength(1);
        expect(yield* Database.query(Filter.type(Agent.Session)).run).toEqual([]);
      }).pipe(Effect.provide(makeLayer(fakeCalls(events))));
    }),
  );
  describe('routing a turn addressed to Kai', () => {
    /** Runs one addressed turn through the process and answers the hand-off the fake service recorded. */
    const handOne = (agentNames: readonly string[], disabled: readonly string[] = []) =>
      Effect.gen(function* () {
        const events = yield* Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();
        const handoffs: Handoff[] = [];
        const next = { current: yield* Deferred.make<void>() };
        return yield* Effect.gen(function* () {
          const { meeting } = yield* createMeeting;
          const agents: Agent.Agent[] = [];
          for (const name of agentNames) {
            agents.push(yield* createAgent(name, disabled.includes(name) ? false : undefined));
          }
          const expected = (yield* Database.query(Filter.type(Agent.Agent)).run).find(
            (agent) => agent.enabled !== false,
          );
          const handle = yield* spawn(meeting);
          yield* Queue.offerAll(events, [line(ALICE, 'Kai, what is next?', 0), line(BOB, 'Hm.', 1)]);
          yield* Deferred.await(next.current).pipe(Effect.timeout('5 seconds'));
          yield* Queue.end(events);
          expect(succeeded(yield* untilEnded(handle))).toBe(true);
          expect(handoffs).toHaveLength(1);
          const [{ session, prompt, options }] = handoffs;
          // The prompt, sender and annotations are the same whichever way the turn goes.
          expect(textOf(prompt).at(-1)).toBe('Kai, what is next?');
          expect(options?.sender).toEqual({ identityDid: ALICE });
          expect(
            Option.getOrUndefined(
              Annotation.getDictionary(options?.annotations ?? {}, Addressing.PromptSourceAnnotation),
            ),
          ).toMatchObject({ meeting: Obj.getURI(meeting), call: 'rtk-meeting', speaker: ALICE });
          expect(Obj.getKeys(session, MeetingSession.SESSION_KEY_SOURCE).map((key) => key.id)).toEqual([meeting.id]);
          // Read while the database is open: the parent is resolved through it.
          const parent = Obj.getParent(session)?.id;
          const instructions = session.instructions ? (yield* Database.load(session.instructions)).id : undefined;
          const agentInstructions = agents[0] ? (yield* Database.load(agents[0].instructions)).id : undefined;
          return {
            meeting,
            agents,
            expected,
            parent,
            instructions,
            agentInstructions,
            isAgentSession: Agent.isAgentSession(session),
          };
        }).pipe(Effect.provide(makeLayer(fakeCalls(events), fakeAgent(handoffs, next))));
      });

    it.live("with no agent in the space, the turn goes to the meeting's own session", () =>
      Effect.gen(function* () {
        const { meeting, parent, isAgentSession } = yield* handOne([]);
        expect(parent).toBe(meeting.id);
        expect(isAgentSession).toBe(false);
      }),
    );

    it.live('with one agent, the turn goes to the session that agent keeps for the meeting, through its router', () =>
      Effect.gen(function* () {
        const { agents, parent, instructions, agentInstructions, isAgentSession } = yield* handOne(['Ada']);
        // Parented to the agent, so `Agent.Service` routes its turns through the agent's router.
        expect(parent).toBe(agents[0].id);
        expect(isAgentSession).toBe(true);
        // Steered by the agent's instructions, as the agent's Discord thread sessions are.
        expect(instructions).toBeDefined();
        expect(instructions).toBe(agentInstructions);
      }),
    );

    it.live('with several agents, the turn goes to the first in the query order', () =>
      Effect.gen(function* () {
        const { expected, parent } = yield* handOne(['Ada', 'Grace', 'Linus']);
        expect(expected).toBeDefined();
        expect(parent).toBe(expected?.id);
      }),
    );

    it.live('a disabled agent is skipped: the turn goes to the first enabled one', () =>
      Effect.gen(function* () {
        const { agents, expected, parent } = yield* handOne(['Ada', 'Grace', 'Linus'], ['Ada', 'Linus']);
        expect(expected?.name).toBe('Grace');
        expect(parent).toBe(agents[1].id);
      }),
    );

    it.live("with every agent disabled, the turn goes to the meeting's own session", () =>
      Effect.gen(function* () {
        const { meeting, parent, isAgentSession } = yield* handOne(['Ada'], ['Ada']);
        expect(parent).toBe(meeting.id);
        expect(isAgentSession).toBe(false);
      }),
    );
  });
});
