//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Semaphore from 'effect/Semaphore';
import * as Stream from 'effect/Stream';

import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Database, Feed, Filter, Obj } from '@dxos/echo';
import { EntityId, IdentityDid } from '@dxos/keys';
import { log } from '@dxos/log';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { Transcript } from '@dxos/types';

import { Meeting } from '#types';

import * as Addressing from './Addressing.ts';
import * as MeetingSession from './MeetingSession.ts';

/**
 * Records what the process did with a turn addressed to the agent as a status line in its trace, which the trace panel
 * shows beside the session's own turn.
 */
const traceHandoff = (statusText: string) =>
  Trace.write(Trace.CompleteBlock, {
    messageId: EntityId.random(),
    role: 'tool',
    block: { _tag: 'status', statusText },
  });

/** One process per room: the app spawns it against the room's `Meeting`, which is also the spawn's target. */
export const KEY = 'org.dxos.plugin.meeting.process.participant';

/** Set on a process spawned in the app rather than on EDGE, so the agent session it makes is marked to run there too. */
export const LocalAnnotation = Annotation.make({
  id: 'org.dxos.plugin.meeting.annotation.local',
  schema: Schema.Boolean,
});

/** `listen` starts listening to the RealtimeKit meeting; `stop` closes the stream and ends the process. */
export const Input = Schema.Union([
  Schema.TaggedStruct('listen', { meetingId: CallsService.MeetingId }),
  Schema.TaggedStruct('stop', {}),
]);
export type Input = Schema.Schema.Type<typeof Input>;

/** An event accepted from the stream, with the id of the entry it becomes, kept until it is in the feed. */
const Accepted = Schema.Struct({ id: EntityId, key: Schema.String, event: CallsService.TranscriptEvent });
type Accepted = Schema.Schema.Type<typeof Accepted>;

/**
 * How long one alarm listens before the process re-arms and listens again. A Durable Object host holds an alarm open for
 * at most 14 minutes and drops work that outlives the invocation that started it, so listening runs inside the alarm.
 */
export const LISTEN_WINDOW_MS = 10 * 60_000;

/** An alarm past the window, re-armed when the window ends; it fires only if the host died while listening. */
const WATCHDOG_MARGIN_MS = 60_000;

/**
 * How far ahead listening is scheduled: past compute-service's 500 ms settle horizon, so each window runs in an alarm
 * invocation of its own rather than inside the request or the previous alarm that scheduled it, whose end would drop
 * the agent socket.
 */
export const ALARM_DELAY_MS = 1_000;

/**
 * Longest a window's end waits for its hand-offs: an agent that never answers must not keep the window, and with it the
 * next window and a Stop, waiting; a hand-off still running then is interrupted and logged.
 */
const HANDOFF_WAIT = Duration.minutes(2);

/** How often a listening alarm checks whether `stop` arrived, in another invocation. */
const STOP_POLL_MS = 200;

/** Recent dedupe keys kept in durable state; RealtimeKit replays at most a resume's queue, never older lines. */
const SEEN_LIMIT = 500;

const MeetingIdCell = StorageService.cell(Schema.fromJsonString(CallsService.MeetingId), 'meetingId');
const PendingCell = StorageService.cell(Schema.fromJsonString(Schema.Array(Accepted)), 'pending').pipe(
  StorageService.withDefault((): readonly Accepted[] => []),
);
/** How the process is to end once nothing is pending: kept while a failed append holds the end back. */
const EndingCell = StorageService.cell(
  Schema.fromJsonString(Schema.Struct({ failure: Schema.optional(Schema.String) })),
  'ending',
);

/** How long an ending process waits before it retries appending what is still pending. */
export const APPEND_RETRY_MS = 5_000;

/** Set by `stop`, so an alarm after an eviction ends the process rather than listening again. */
const StoppedCell = StorageService.cell(Schema.fromJsonString(Schema.Boolean), 'stopped').pipe(
  StorageService.withDefault(() => false),
);
const SeenCell = StorageService.cell(Schema.fromJsonString(Schema.Array(Schema.String)), 'seen').pipe(
  StorageService.withDefault((): readonly string[] => []),
);

/**
 * A segment is the same segment when its speaker, start and text match: `started` alone is to the second, so two short
 * lines of one speaker can share it.
 */
export const dedupeKey = (event: CallsService.TranscriptEvent): string =>
  CallsService.isTranscriptGap(event)
    ? ['gap', event.from, event.to].join('\u0000')
    : [event.speaker, event.started, event.text].join('\u0000');

/**
 * Who a segment's speaker is, from the participant name calls-service gave it: a guest by the label its identity
 * presents it under, an identity by its verified DID, anyone else by the name RealtimeKit has.
 */
export const toSpeaker = (participant: string): Transcript.Speaker => {
  const { identity, label } = CallsService.parseParticipantName(participant);
  if (label !== undefined) {
    return { id: participant, actor: { name: label } };
  }
  return IdentityDid.isValid(identity)
    ? { id: identity, actor: { identityDid: identity } }
    : { id: identity, actor: { name: identity } };
};

/** What an event is in the transcript: an utterance of its speaker, or a gap. */
export const toContent = (
  id: EntityId,
  event: CallsService.TranscriptEvent,
  transcript: Pick<Transcript.Transcript, 'started'>,
): Transcript.Utterance | Transcript.Gap => {
  const at = (time: string) => Date.parse(time) - Transcript.startedAt(transcript);
  return CallsService.isTranscriptGap(event)
    ? { _tag: 'gap', id, start: at(event.from), end: at(event.to) }
    : {
        _tag: 'utterance',
        id,
        final: true,
        text: event.text,
        start: at(event.started),
        speaker: toSpeaker(event.speaker),
      };
};

/**
 * The agent a turn addressed to Kai goes to: the first enabled `Agent` the meeting's space holds, in the query's own
 * order; none when the space has no enabled agent. An agent counts as enabled unless `enabled` is explicitly false.
 */
export const firstAgent = Database.query(Filter.type(Agent.Agent)).run.pipe(
  Effect.map((agents) => agents.find((agent) => agent.enabled !== false)),
  Effect.orDie,
);

/**
 * Hands a turn addressed to Kai to an agent, as the Discord intake hands a thread's message to the agent bound to it.
 * With an agent in the space, the turn goes to the session that agent keeps for the meeting, parented to it, so
 * `Agent.Service` routes it through the agent's router: on EDGE the agent's `Agent` object queues it as a wake and
 * delivers it to the session's process, and in the app the local `Agent.Service` runs it. In a space with no agent, the
 * turn goes to the meeting's own session. Either way the prompt carries the turn, its speaker as sender and where it
 * came from as annotations, so the meeting skill answers it in the meeting.
 */
export const routeTurn = Effect.fnUntraced(function* (
  service: Agent.ServiceApi,
  meeting: Meeting.Meeting,
  turn: Addressing.Turn,
  { callMeetingId, local }: { callMeetingId: CallsService.MeetingId; local: boolean },
) {
  const target = yield* firstAgent;
  const session = target
    ? yield* MeetingSession.ensureAgentSession(meeting, target, { remote: !local })
    : yield* MeetingSession.ensureSession(meeting, { remote: !local });
  const { prompt, sender, annotations } = Addressing.toAgentPrompt(turn, {
    spaceId: Obj.getDatabase(meeting)?.spaceId,
    meeting: Obj.getURI(meeting),
    name: meeting.name,
    callMeetingId,
    agentName: Addressing.AGENT_NAME,
  });
  yield* service.sendEvent({ content: prompt, target: { kind: 'session', session }, sender, annotations });
  return { agent: target, session };
});

/**
 * The Meeting Participant Process: listens to a meeting through `CallsService.transcript` and appends each segment,
 * and each gap, to the `Meeting`'s transcript feed once, in arrival order. It runs unchanged locally and
 * on EDGE; the host supplies the `CallsService` implementation.
 *
 * Each accepted event is stored in the process's durable state with its entry's id before it is appended, so an
 * eviction between the two neither loses it nor appends it twice: a restart appends what is stored unless the feed
 * already holds that id.
 */
export type Options = {
  /** How long one alarm listens; {@link LISTEN_WINDOW_MS} unless a test shortens it. */
  listenWindowMs?: number;
  /** How far ahead listening is scheduled; {@link ALARM_DELAY_MS} unless a test shortens it. */
  alarmDelayMs?: number;
  /** How long an ending process waits to retry a failed append; {@link APPEND_RETRY_MS} unless a test shortens it. */
  appendRetryMs?: number;
  /** How long an addressing speaker may pause; {@link Addressing.QUIET_MS} unless a test shortens it. */
  quietMs?: number;
};

export const make = ({
  listenWindowMs = LISTEN_WINDOW_MS,
  alarmDelayMs = ALARM_DELAY_MS,
  appendRetryMs = APPEND_RETRY_MS,
  quietMs = Addressing.QUIET_MS,
}: Options = {}) =>
  Operation.makeDurable({
    key: KEY,
    name: 'Meeting participant',
    input: Input,
    output: Schema.Void,
    // The agent session and its bindings are written when a line first addresses the agent; the space's agents are read.
    types: [
      Meeting.Meeting,
      Transcript.Transcript,
      Feed.Feed,
      Transcript.TranscriptEntry,
      Agent.Agent,
      Agent.Session,
      Skill.Skill,
      ...TrajectoryStore.types,
    ],
    services: [Database.Service, CallsService.Contract],
    // Lines that address the agent go to the space's agent where the host serves agents; elsewhere they are only transcribed.
    optionalServices: [Agent.Service],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.gen(function* () {
        const target = Annotation.getDictionary(ctx.params.annotations, Process.TargetAnnotation).pipe(
          Option.getOrUndefined,
        );
        if (target == null) {
          return yield* Effect.die(new Error('The meeting participant process requires its target set to a Meeting.'));
        }
        const local = Annotation.getDictionary(ctx.params.annotations, LocalAnnotation).pipe(
          Option.getOrElse(() => false),
        );
        const meeting = yield* Database.resolve(target, Meeting.Meeting).pipe(Effect.orDie);
        const transcript = yield* Database.load(meeting.transcript).pipe(Effect.orDie);
        const feed = yield* Database.load(transcript.feed).pipe(Effect.orDie);
        const calls = yield* CallsService.Contract;
        const agent = yield* Effect.serviceOption(Agent.Service);
        const classify = Addressing.namedClassifier([Addressing.AGENT_NAME]);
        /** One handoff at a time, so the first two turns of a meeting cannot each make a session. */
        const handoffs = yield* Semaphore.make(1);
        /** Held in memory: a turn not handed off when the host evicts the process is dropped, its lines kept in the feed. */
        let addressing = Addressing.initial;
        let quiet: Fiber.Fiber<void> | undefined;
        /** The RealtimeKit meeting the current window listens to, which the agent's header names. */
        let callMeetingId: CallsService.MeetingId | undefined;

        /**
         * Hands an addressed turn to the space's agent through its router, or, in a space with no agent, to the meeting's
         * own session (see {@link routeTurn}).
         */
        const handOff = Effect.fnUntraced(
          function* (turn: Addressing.Turn) {
            const said = `${Addressing.AGENT_NAME} addressed by ${turn.speaker}: "${turn.lines.map((line) => line.text).join(' ')}"`;
            if (Option.isNone(agent) || callMeetingId === undefined) {
              log.info('line addressed to the agent, but this host serves no agent', { speaker: turn.speaker });
              yield* traceHandoff(`${said}; this host serves no agent, so it is only transcribed.`);
              return;
            }
            const routed = yield* routeTurn(agent.value, meeting, turn, { callMeetingId, local });
            yield* traceHandoff(
              routed.agent
                ? `${said}; routed to agent ${routed.agent.name ?? routed.agent.id} (${Obj.getURI(routed.agent)}) through its router, in session ${Obj.getURI(routed.session)}.`
                : `${said}; the space has no agent, so it was handed to the meeting's session ${Obj.getURI(routed.session)}.`,
            );
          },
          (effect, turn) =>
            effect.pipe(
              handoffs.withPermits(1),
              Effect.catchCause((cause) =>
                Effect.gen(function* () {
                  log.warn('handing a line to the agent failed', { cause: Cause.pretty(cause) });
                  yield* traceHandoff(
                    `Handing a line from ${turn.speaker} to ${Addressing.AGENT_NAME} failed: ${Cause.squash(cause)}`,
                  );
                }),
              ),
            ),
        );

        /** Hand-offs started and not yet awaited by a window's end. */
        const inFlight = new Set<Fiber.Fiber<void>>();

        /**
         * Starts a hand-off on a fiber of its own, so ingesting the transcript never waits for the agent, and the stream
         * fiber's interruption at a window's end cannot cut a hand-off short.
         */
        const startHandOff = (turn: Addressing.Turn) =>
          Effect.forkDetach(handOff(turn)).pipe(Effect.tap((fiber) => Effect.sync(() => inFlight.add(fiber))));

        /**
         * Waits until no hand-off is in flight, including those started while it waits (a turn flushed during the drain):
         * a window ends only after them, since the host may drop its invocation. One bound covers the whole drain.
         */
        const awaitHandOffs = Effect.gen(function* () {
          const awaited: Fiber.Fiber<void>[] = [];
          const drained = yield* Effect.gen(function* () {
            while (inFlight.size > 0) {
              const fibers = [...inFlight];
              inFlight.clear();
              awaited.push(...fibers);
              yield* Fiber.awaitAll(fibers);
            }
          }).pipe(Effect.timeoutOption(HANDOFF_WAIT));
          if (Option.isNone(drained)) {
            log.warn('agent hand-offs still running at the window end; interrupting them');
            const running = [...awaited, ...inFlight];
            inFlight.clear();
            yield* Effect.forEach(running, Fiber.interrupt, { discard: true });
          }
        });

        /** Hands off the turn being collected, if any, now: its speaker went quiet, or the window is ending. */
        const flushTurn = Effect.gen(function* () {
          if (quiet !== undefined) {
            const fiber = quiet;
            quiet = undefined;
            yield* Fiber.interrupt(fiber);
          }
          const { state, flushed } = Addressing.flush(addressing);
          addressing = state;
          if (flushed) {
            yield* startHandOff(flushed);
          }
        });

        /** Runs a line through the trigger filter; a turn another speaker ends is handed off at once. */
        const observe = (line: Addressing.Line) =>
          Effect.gen(function* () {
            const { state, flushed } = Addressing.step(addressing, line, classify);
            // An ignored line (the agent's own) changes nothing, so it must not restart the quiet timer either.
            if (state === addressing && !flushed) {
              return;
            }
            addressing = state;
            if (flushed) {
              yield* startHandOff(flushed);
            }
            yield* armQuiet;
          });

        /** (Re)starts the quiet timer for the turn being collected, if any; it hands the turn off when it fires. */
        const armQuiet = Effect.gen(function* () {
          if (quiet !== undefined) {
            yield* Fiber.interrupt(quiet);
            quiet = undefined;
          }
          if (addressing.turn !== undefined) {
            quiet = yield* Effect.sleep(Duration.millis(quietMs)).pipe(
              Effect.andThen(
                // Uninterruptible, so a window ending now cannot drop a turn between taking it and starting its hand-off.
                Effect.uninterruptible(
                  Effect.suspend(() => {
                    quiet = undefined;
                    const result = Addressing.flush(addressing);
                    addressing = result.state;
                    return result.flushed ? startHandOff(result.flushed) : Effect.void;
                  }),
                ),
              ),
              Effect.forkChild,
            );
          }
        });

        /**
         * Appends a stored event unless the feed already holds its entry, and forgets it once the feed has it durably.
         * Reports whether it landed; a failed append keeps it stored, so the next alarm, or a restart, appends it.
         */
        const appendOne = (accepted: Accepted) =>
          Effect.gen(function* () {
            const existing = yield* Feed.query(feed, Filter.id(accepted.id)).run;
            if (existing.length === 0) {
              // The entry and its content share an id, so a line can be found in the feed by it.
              const { id, event } = accepted;
              yield* Feed.append(feed, [
                Obj.make(Transcript.TranscriptEntry, { id, content: toContent(id, event, transcript) }),
              ]);
            }
            // An append can return before the write lands; only a flush confirms it.
            yield* Database.flush();
            const pending = yield* PendingCell.get;
            yield* PendingCell.set(pending.filter((entry) => entry.id !== accepted.id));
            return true;
          }).pipe(
            Effect.catchCause((cause) =>
              Effect.sync(() => {
                log.warn('transcript line kept for a retry', { id: accepted.id, cause: Cause.pretty(cause) });
                return false;
              }),
            ),
          );

        /** Appends what is stored, in arrival order, stopping at the first that fails so no later line overtakes it. */
        const appendPending = Effect.gen(function* () {
          for (const accepted of yield* PendingCell.get) {
            if (!(yield* appendOne(accepted))) {
              return;
            }
          }
        });

        // TODO(dmaretskyi): Mark the line that addresses the agent on its own feed entry, so devices play the cue and show
        //  Working as it arrives ("Kai heard you", not "Kai started"), not after the quiet wait and the session's start (D-49).
        /** Accepts an event once: stores it, then appends it. */
        const accept = (event: CallsService.TranscriptEvent) =>
          Effect.gen(function* () {
            const key = dedupeKey(event);
            const seen = yield* SeenCell.get;
            if (seen.includes(key)) {
              return;
            }
            const accepted: Accepted = { id: EntityId.random(), key, event };
            yield* PendingCell.set([...(yield* PendingCell.get), accepted]);
            yield* SeenCell.set([...seen, key].slice(-SEEN_LIMIT));
            yield* appendPending;
            if (CallsService.isTranscriptGap(event)) {
              // Speech may be missing, so whatever the speaker said to the agent so far goes now.
              yield* flushTurn;
            } else {
              // A guest addresses the agent under its label: its identity's DID would name whoever added it.
              const { identity, label } = CallsService.parseParticipantName(event.speaker);
              yield* observe({
                id: accepted.id,
                speaker: label ?? identity,
                text: event.text,
                started: event.started,
                ...(label !== undefined ? { guest: true } : {}),
              });
            }
          });

        /**
         * Set by `stop`, which arrives in an invocation of its own. A listening alarm polls it rather than awaiting a promise
         * the other invocation resolves: a host may drop a promise settled from another request.
         */
        let stopped = false;
        /** Whether an alarm is listening now, so `stop` leaves ending the process to it. */
        let listening = false;

        const awaitStop = Effect.gen(function* () {
          while (!stopped) {
            yield* Effect.sleep(Duration.millis(STOP_POLL_MS));
          }
        });

        /**
         * Writes what is still pending, then ends the process as `ending` says. Ending clears the process's storage, so
         * while a line is still pending the process stays and retries from an alarm instead.
         */
        const finish = (ending: { failure?: string } = {}) =>
          Effect.gen(function* () {
            // A turn carried over from the last window, when Stop arrives between windows, still reaches the agent.
            yield* flushTurn;
            yield* awaitHandOffs;
            yield* appendPending;
            if ((yield* PendingCell.get).length > 0) {
              yield* EndingCell.set(ending);
              yield* ctx.setAlarm(appendRetryMs);
              return;
            }
            if (ending.failure === undefined) {
              ctx.succeed();
            } else {
              ctx.fail(new Error(ending.failure));
            }
          });

        /**
         * Listens for one window inside the alarm that runs it: the host keeps an alarm, and the agent socket opened in
         * it, alive until the handler returns. Ends the process when the stream ends; re-arms when the window passes.
         */
        const listenWindow = (meetingId: CallsService.MeetingId) =>
          Effect.gen(function* () {
            yield* ctx.setAlarm(listenWindowMs + WATCHDOG_MARGIN_MS);
            callMeetingId = meetingId;
            const fiber = yield* calls.transcript({ meetingId }).pipe(Stream.runForEach(accept), Effect.forkChild);
            // A turn the last window carried over resumes its quiet timer here.
            yield* armQuiet;
            const outcome = yield* Fiber.await(fiber).pipe(
              Effect.map((exit) => ({ _tag: 'ended' as const, exit })),
              Effect.raceFirst(awaitStop.pipe(Effect.as({ _tag: 'stopped' as const }))),
              Effect.timeoutOption(Duration.millis(listenWindowMs)),
            );
            if (Option.isNone(outcome) || outcome.value._tag === 'stopped') {
              // The quiet timer dies with this invocation, so an open turn is handed off and its hand-off finishes
              // while the stream still listens: speech meanwhile is transcribed, not lost to a socket parked too long.
              yield* flushTurn;
              yield* awaitHandOffs;
              // Interrupting the stream closes the agent's socket from the invocation that opened it.
              yield* Fiber.interrupt(fiber);
              quiet = undefined;
              if (stopped) {
                yield* flushTurn;
                yield* awaitHandOffs;
                yield* finish();
              } else {
                // A turn opened since the drain carries into the next window, which starts at once: waiting on its
                // hand-off here would keep the parked socket past its resume grace, losing the speech meanwhile.
                yield* ctx.setAlarm(alarmDelayMs);
              }
              return;
            }
            const { exit } = outcome.value;
            yield* flushTurn;
            yield* awaitHandOffs;
            if (stopped || Exit.isSuccess(exit)) {
              yield* finish();
              return;
            }
            log.warn('meeting transcript failed', { meetingId, cause: exit.cause });
            yield* finish({ failure: `The meeting's transcript failed: ${String(exit.cause)}` });
          });

        // Restarted after an eviction: what was accepted but not yet appended goes first; the alarm listens again.
        yield* appendPending.pipe(Effect.orDie);

        return {
          onAlarm: () =>
            Effect.gen(function* () {
              const meetingId = Option.getOrUndefined(yield* MeetingIdCell.get);
              const ending = yield* EndingCell.get;
              if (Option.isSome(ending)) {
                yield* finish(ending.value);
                return;
              }
              if (stopped || (yield* StoppedCell.get)) {
                yield* finish();
                return;
              }
              if (meetingId === undefined) {
                return;
              }
              yield* appendPending;
              listening = true;
              yield* listenWindow(meetingId).pipe(
                Effect.ensuring(
                  Effect.sync(() => {
                    listening = false;
                  }),
                ),
              );
            }).pipe(Effect.orDie),
          onInput: (input: Input) =>
            Effect.gen(function* () {
              switch (input._tag) {
                case 'listen':
                  // A process that accepted `stop` is ending; listening again would outlive the Stop.
                  if (stopped || (yield* StoppedCell.get)) {
                    return;
                  }
                  yield* MeetingIdCell.set(input.meetingId);
                  yield* ctx.setAlarm(alarmDelayMs);
                  return;
                case 'stop': {
                  stopped = true;
                  yield* StoppedCell.set(true);
                  // A listening alarm notices within a poll, closes the socket from its own invocation and ends the
                  // process; with none listening, the process ends here.
                  if (!listening) {
                    yield* finish();
                  }
                  return;
                }
              }
            }).pipe(Effect.orDie),
        };
      }),
    ),
  );
