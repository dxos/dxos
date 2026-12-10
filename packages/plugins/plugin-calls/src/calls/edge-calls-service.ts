//
// Copyright 2026 DXOS.org
//

import type * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Service from '@dxos/compute/Service';
import { BaseError } from '@dxos/errors';
import { log } from '@dxos/log';

import { CallsService } from '#types';

/** RealtimeKit's agent WebSocket. */
export const AGENT_WS_URL = 'wss://api.realtime.cloudflare.com/agent-ws/v1';
export const AGENT_WS_PROTOCOL = 'realtimekit.v1';

/** RealtimeKit keeps a dropped agent's connection, and queues its events, for this long. */
export const RESUME_GRACE = Duration.seconds(5);
/** Pings notice a silent drop inside the grace period, while the connection can still resume. */
export const PING_INTERVAL = Duration.seconds(3);
export const PING_TIMEOUT = Duration.seconds(2);
/** How long a fresh connection may take to report `session.started` before the attempt counts as failed. */
export const SESSION_START_TIMEOUT = Duration.seconds(10);
const RESUME_BACKOFF = Duration.millis(500);
const RECONNECT_BACKOFF_MAX = Duration.seconds(30);
/** Fresh tokens RealtimeKit may refuse in a row before the listener fails rather than minting another. */
const MAX_TOKEN_REFUSALS = 3;

/** A client close that makes RealtimeKit remove the agent at once, with no grace period. */
export const CLOSE_LEAVE = 1000;
/** A client close that keeps the agent's connection for the grace period, so it can resume. */
export const CLOSE_RESUMABLE = 4000;

/** The agent's participant, as calls-service added it for one meeting. */
export type AgentGrant = {
  /** The agent's participant token, sent as `Bearer`. */
  token: string;
  /** The agent's own RealtimeKit participant id, so its own join is not counted as a human. */
  participantId: string;
  /** The agent's `custom_participant_id`: whoever joins under it is an agent, never a human. */
  customParticipantId: string;
};

/**
 * What the EDGE implementation needs from calls-service, which holds RealtimeKit's API key. Each failure is a
 * `Service.CallError` carrying a `CallsService` error.
 */
export type EdgeCallsBackend = {
  findMeeting: (roomId: string) => Effect.Effect<string | undefined, Service.CallError>;
  /** The meeting's live roster, its agent marked `hidden`. */
  participants: (meetingId: string) => Effect.Effect<readonly CallsService.Participant[], Service.CallError>;
  /**
   * Adds the agent to the meeting, or mints a new token for the one already added, and returns the token. Fails with
   * `NotAllowed` unless the meeting is titled with a room in the process's own space.
   */
  grantAgent: (meetingId: string) => Effect.Effect<AgentGrant, Service.CallError>;
};

/** An open agent WebSocket. */
export type AgentSocket = {
  send: (text: string) => void;
  close: (code: number, reason?: string) => void;
};

export type AgentSocketHandlers = {
  onMessage: (text: string) => void;
  onClose: (code: number, reason: string) => void;
};

/** The agent WebSocket did not open; `context.status` is the HTTP status of a refused upgrade. */
export class AgentConnectError extends BaseError.extend('AgentConnectError', 'The agent WebSocket did not open.') {
  /** The refused upgrade's HTTP status, absent when the network failed. */
  get status(): number | undefined {
    const status = this.context.status;
    return typeof status === 'number' ? status : undefined;
  }
}

/** Opens the agent WebSocket; succeeds once RealtimeKit has upgraded the connection. */
export type AgentSocketConnect = (
  request: { url: string; token: string },
  handlers: AgentSocketHandlers,
) => Effect.Effect<AgentSocket, AgentConnectError>;

/** The server side of a Workers outbound WebSocket, as `fetch` returns it on a 101. */
type WorkerWebSocket = {
  accept: () => void;
  send: (text: string) => void;
  close: (code?: number, reason?: string) => void;
  addEventListener: ((type: 'message', listener: (event: { data: unknown }) => void) => void) &
    ((type: 'close', listener: (event: { code: number; reason: string }) => void) => void);
};

const hasWebSocket = (response: Response): response is Response & { webSocket: WorkerWebSocket | null } =>
  'webSocket' in response;

/**
 * Opens the agent WebSocket from a Worker or Durable Object: `fetch` with `Upgrade`, because the `WebSocket`
 * constructor cannot send the `Authorization` header RealtimeKit requires.
 */
export const workerdAgentSocket: AgentSocketConnect = ({ url, token }, handlers) =>
  Effect.tryPromise({
    try: (signal) =>
      fetch(url.replace(/^wss:/, 'https:'), {
        signal,
        headers: {
          'Upgrade': 'websocket',
          'Authorization': `Bearer ${token}`,
          'Sec-WebSocket-Protocol': AGENT_WS_PROTOCOL,
        },
      }),
    catch: (cause) => new AgentConnectError({ cause }),
  }).pipe(
    Effect.flatMap((response) => {
      const webSocket = hasWebSocket(response) ? response.webSocket : null;
      if (response.status !== 101 || !webSocket) {
        return Effect.fail(new AgentConnectError({ context: { status: response.status } }));
      }
      webSocket.accept();
      webSocket.addEventListener('message', (event) => {
        if (typeof event.data === 'string') {
          handlers.onMessage(event.data);
        }
      });
      webSocket.addEventListener('close', (event) => handlers.onClose(event.code, event.reason));
      return Effect.succeed<AgentSocket>({
        send: (text) => webSocket.send(text),
        close: (code, reason) => {
          try {
            webSocket.close(code, reason);
          } catch (error) {
            // A Durable Object closes a socket only from the invocation that opened it; that invocation's end closes it.
            log.info('agent socket not closed from this invocation', { error });
          }
        },
      });
    }),
  );

export type EdgeCallsServiceOptions = {
  backend: EdgeCallsBackend;
  connect: AgentSocketConnect;
};

//
// The agent protocol: every message is `{ category, name, data }`; requests and their results carry a `request_id`.
//

const Speaker = Schema.Struct({
  participant_id: Schema.optional(Schema.NullOr(Schema.String)),
  custom_participant_id: Schema.optional(Schema.NullOr(Schema.String)),
  /** The participant's `name`, which calls-service sets to the verified identity DID. */
  display_name: Schema.optional(Schema.NullOr(Schema.String)),
});

const PresenceParticipant = Schema.Struct({
  peer_id: Schema.String,
  participant_id: Schema.optional(Schema.NullOr(Schema.String)),
  custom_participant_id: Schema.optional(Schema.NullOr(Schema.String)),
  display_name: Schema.optional(Schema.NullOr(Schema.String)),
});
type PresenceParticipant = typeof PresenceParticipant.Type;

const TranscriptData = Schema.Struct({
  text: Schema.String,
  is_final: Schema.Boolean,
  started_at: Schema.String,
  ended_at: Schema.optional(Schema.NullOr(Schema.String)),
  speaker: Speaker,
});

const Envelope = Schema.Struct({
  category: Schema.String,
  name: Schema.optional(Schema.String),
  request_id: Schema.optional(Schema.String),
  data: Schema.optional(Schema.Unknown),
});

const ConnectionResult = Schema.Struct({ connection: Schema.Struct({ id: Schema.String }) });
const PresenceData = Schema.Struct({ participant: PresenceParticipant });

const decodeEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(Envelope));
const decodeTranscript = Schema.decodeUnknownOption(TranscriptData);
const decodeConnection = Schema.decodeUnknownOption(ConnectionResult);
const decodePresence = Schema.decodeUnknownOption(PresenceData);

const request = (requestId: string, name: string) =>
  JSON.stringify({ category: 'request', request_id: requestId, name, data: {} });

const agentUrl = (connectionId?: string): string => {
  const url = new URL(AGENT_WS_URL);
  url.searchParams.set('subscriptions', 'transcript,participant');
  if (connectionId) {
    url.searchParams.set('connection_id', connectionId);
  }
  return url.href;
};

const callFailure = (cause: CallsService.Failure): Service.CallError =>
  new Service.CallError({ message: cause.message, cause });

const callsFailure = (message: string, context?: Record<string, unknown>) =>
  callFailure(new CallsService.CallsError({ message, context }));

/** Humans are keyed by identity and device: the roster and the socket's presence events both carry them. */
const humanKey = (identity: string | null | undefined, device: string | null | undefined) =>
  `${identity ?? ''}\u0000${device ?? ''}`;

/** What one connection's handlers push; `connection` lets the loop ignore a superseded socket. */
type Signal =
  | { _tag: 'message'; connection: number; text: string }
  | { _tag: 'closed'; connection: number; code: number; reason: string };

/** How the listener ends. */
type Outcome = { _tag: 'complete'; reason: string } | { _tag: 'reconnect'; fresh: boolean };

/**
 * A socket closed resumably because its consumer stopped reading, as at the end of a process's listening window, kept
 * so the meeting's next listener resumes it within the grace period.
 */
type Parked = {
  grant: AgentGrant;
  connectionId: string;
  /** When the socket was closed: the grace period runs from here. */
  closedAt: number;
  /** When its last signal arrived: if the resume fails, the gap starts here. */
  lastSignalAt: number;
  peers: ReadonlyMap<string, string>;
};

const isoTime = (millis: number) => new Date(millis).toISOString();

/**
 * One listener: the agent's socket for one meeting, kept alive across drops, yielding final segments and gaps to
 * `output`. Runs until the meeting ends, the last human leaves, or a failure a reconnect cannot repair.
 */
const listen = ({
  backend,
  connect,
  meetingId,
  output,
  parked,
}: EdgeCallsServiceOptions & {
  meetingId: string;
  output: Queue.Queue<CallsService.TranscriptEvent, Service.CallError | Cause.Done>;
  parked: Map<string, Parked>;
}) =>
  Effect.gen(function* () {
    const previous = parked.get(meetingId);
    parked.delete(meetingId);
    const signals = yield* Queue.unbounded<Signal>();
    let grant = previous?.grant ?? (yield* backend.grantAgent(meetingId));
    let connectionNumber = 0;
    let socket: AgentSocket | undefined;
    let connectionId = previous?.connectionId;
    let lastSignalAt = 0;
    let requestNumber = 0;
    const humans = new Set<string>();
    /** Peers seen joining, so a leave that carries only a peer id still finds its human. */
    const peers = new Map<string, string>(previous?.peers);

    const closeCurrent = (code: number, reason: string) => {
      socket?.close(code, reason);
      socket = undefined;
    };

    const nextRequestId = (name: string) => `${name}-${++requestNumber}`;

    /** Opens a socket whose signals carry a fresh connection number; the previous socket's are ignored from now on. */
    const open = (connectionIdToResume?: string) =>
      Effect.gen(function* () {
        const number = ++connectionNumber;
        const opened = yield* connect(
          { url: agentUrl(connectionIdToResume), token: grant.token },
          {
            onMessage: (text) => Queue.offerUnsafe(signals, { _tag: 'message', connection: number, text }),
            onClose: (code, reason) => Queue.offerUnsafe(signals, { _tag: 'closed', connection: number, code, reason }),
          },
        );
        socket = opened;
        lastSignalAt = yield* Clock.currentTimeMillis;
        return number;
      });

    /** The next signal of the current connection, or none once `timeout` passes. */
    const nextSignal = (connection: number, timeout: Duration.Duration) =>
      Effect.gen(function* () {
        const deadline = (yield* Clock.currentTimeMillis) + Duration.toMillis(timeout);
        while (true) {
          const remaining = deadline - (yield* Clock.currentTimeMillis);
          if (remaining <= 0) {
            return Option.none<Signal>();
          }
          const signal = yield* Queue.take(signals).pipe(Effect.timeoutOption(Duration.millis(remaining)));
          if (Option.isNone(signal) || signal.value.connection === connection) {
            return signal;
          }
        }
      });

    /** The connection once it reports `session.started`, skipping what arrives first; none if it closes or times out. */
    const awaitSessionStart = (connection: number) =>
      Effect.gen(function* () {
        const deadline = (yield* Clock.currentTimeMillis) + Duration.toMillis(SESSION_START_TIMEOUT);
        while (true) {
          const remaining = deadline - (yield* Clock.currentTimeMillis);
          const signal = remaining > 0 ? yield* nextSignal(connection, Duration.millis(remaining)) : Option.none();
          if (Option.isNone(signal)) {
            return Option.none<number>();
          }
          if (signal.value._tag === 'closed') {
            const { code, reason } = signal.value;
            // A refusal or a takeover is final however often it is retried; anything else is a startup miss.
            if (code === CLOSE_LEAVE || code === 4403 || code === 4409) {
              socket = undefined;
              return yield* Effect.fail(
                callsFailure('RealtimeKit closed the agent before the session started.', { code, reason }),
              );
            }
            return Option.none<number>();
          }
          if (Option.getOrUndefined(decodeEnvelope(signal.value.text))?.name === 'session.started') {
            return Option.some(connection);
          }
        }
      });

    /**
     * A fresh connection, subscribed once RealtimeKit reports `session.started`. A failed attempt closes its own socket
     * with 1000 before the next one.
     */
    const subscribeFresh = Effect.gen(function* () {
      let backoff = RESUME_BACKOFF;
      let refusedTokens = 0;
      while (true) {
        const opened = yield* open().pipe(
          Effect.map(Option.some),
          Effect.catch((error: AgentConnectError) =>
            Effect.gen(function* () {
              // An expired token is minted again, a few times; a refused grant is not something a retry repairs.
              if (error.status === 401) {
                if (++refusedTokens > MAX_TOKEN_REFUSALS) {
                  return yield* Effect.fail(callsFailure('RealtimeKit refused every agent token.', { status: 401 }));
                }
                grant = yield* backend.grantAgent(meetingId);
              } else if (error.status !== undefined && error.status >= 400 && error.status < 500) {
                return yield* Effect.fail(callsFailure('RealtimeKit refused the agent.', { status: error.status }));
              }
              return Option.none<number>();
            }),
          ),
        );
        const attempt = Option.isSome(opened) ? yield* awaitSessionStart(opened.value) : Option.none<number>();
        if (Option.isSome(attempt)) {
          connectionId = undefined;
          socket?.send(request(nextRequestId('connection.get'), 'connection.get'));
          return attempt.value;
        }
        closeCurrent(CLOSE_LEAVE, 'connect attempt failed');
        yield* Effect.sleep(backoff);
        backoff = Duration.min(Duration.times(backoff, 2), RECONNECT_BACKOFF_MAX);
      }
    });

    /** Resumes the dropped connection within the grace period, or reports that the grace period has passed. */
    const resume = (droppedAt: number) =>
      Effect.gen(function* () {
        while (connectionId) {
          const remaining = Duration.toMillis(RESUME_GRACE) - ((yield* Clock.currentTimeMillis) - droppedAt);
          if (remaining <= 0) {
            break;
          }
          // An upgrade still pending when the grace period ends is abandoned, so a fresh connection can follow.
          const attempt = yield* open(connectionId).pipe(
            Effect.timeoutOption(Duration.millis(remaining)),
            Effect.catch((error: AgentConnectError) => {
              // RealtimeKit no longer holds the connection, or the token expired: only a fresh one can follow.
              if (error.status === 404 || error.status === 401) {
                connectionId = undefined;
              }
              return Effect.succeed(Option.none<number>());
            }),
          );
          if (Option.isSome(attempt)) {
            return attempt;
          }
          closeCurrent(CLOSE_LEAVE, 'resume attempt failed');
          yield* Effect.sleep(RESUME_BACKOFF);
        }
        return Option.none<number>();
      });

    /** Seeds the humans from the roster, read after the socket subscribed so a leave in between is reported. */
    const readRoster = Effect.gen(function* () {
      const roster = yield* backend.participants(meetingId);
      humans.clear();
      for (const participant of roster) {
        if (!participant.hidden) {
          humans.add(humanKey(participant.identity, participant.device));
        }
      }
    });

    const isAgent = (participant: PresenceParticipant) =>
      participant.participant_id === grant.participantId ||
      participant.custom_participant_id === grant.customParticipantId;

    /** Handles one message of the current connection; returns an outcome when the listener must stop or reconnect. */
    const handleMessage = (text: string, pending: { ping?: { id: string; deadline: number } }) =>
      Effect.gen(function* (): Effect.fn.Return<Option.Option<Outcome>> {
        const envelope = Option.getOrUndefined(decodeEnvelope(text));
        if (!envelope) {
          return Option.none();
        }

        if (envelope.category === 'result') {
          if (envelope.request_id && envelope.request_id === pending.ping?.id) {
            pending.ping = undefined;
          } else if (envelope.request_id?.startsWith('connection.get')) {
            connectionId = Option.getOrUndefined(decodeConnection(envelope.data))?.connection.id ?? connectionId;
          }
          return Option.none();
        }

        switch (envelope.name) {
          case 'transcript.received': {
            const transcript = Option.getOrUndefined(decodeTranscript(envelope.data));
            const segmentText = transcript?.text.trim();
            const speaker = transcript?.speaker.display_name;
            if (transcript?.is_final && segmentText && speaker) {
              yield* Queue.offer(output, {
                speaker,
                text: segmentText,
                started: transcript.started_at,
                ...(transcript.ended_at ? { ended: transcript.ended_at } : {}),
              });
            }
            return Option.none();
          }

          case 'participant.join': {
            const participant = Option.getOrUndefined(decodePresence(envelope.data))?.participant;
            if (participant && !isAgent(participant)) {
              const key = humanKey(participant.display_name, participant.custom_participant_id);
              peers.set(participant.peer_id, key);
              humans.add(key);
            }
            return Option.none();
          }

          case 'participant.leave': {
            const participant = Option.getOrUndefined(decodePresence(envelope.data))?.participant;
            if (!participant) {
              return Option.none();
            }
            const key =
              peers.get(participant.peer_id) ??
              (participant.display_name
                ? humanKey(participant.display_name, participant.custom_participant_id)
                : undefined);
            peers.delete(participant.peer_id);
            if (key) {
              humans.delete(key);
            }
            return humans.size === 0
              ? Option.some<Outcome>({ _tag: 'complete', reason: 'last human left' })
              : Option.none();
          }

          case 'session.ended':
            return Option.some<Outcome>({ _tag: 'complete', reason: 'session ended' });

          case 'session.started':
            // A second start on one connection means the agent was out of the session and its events are lost.
            return Option.some<Outcome>({ _tag: 'reconnect', fresh: true });

          default:
            return Option.none();
        }
      });

    /** Reads the current connection until it drops or the listener must stop; pings to notice a silent drop. */
    const pump = (connection: number) =>
      Effect.gen(function* (): Effect.fn.Return<Outcome, Service.CallError> {
        const pending: { ping?: { id: string; deadline: number } } = {};
        let nextPing = (yield* Clock.currentTimeMillis) + Duration.toMillis(PING_INTERVAL);
        while (true) {
          const now = yield* Clock.currentTimeMillis;
          if (pending.ping && now >= pending.ping.deadline) {
            log.info('agent ping unanswered; reconnecting', { meetingId });
            return { _tag: 'reconnect', fresh: false };
          }
          if (now >= nextPing) {
            const id = nextRequestId('connection.ping');
            socket?.send(request(id, 'connection.ping'));
            pending.ping ??= { id, deadline: now + Duration.toMillis(PING_TIMEOUT) };
            nextPing = now + Duration.toMillis(PING_INTERVAL);
          }
          const wake = Math.min(nextPing, pending.ping?.deadline ?? nextPing) - now;
          const signal = yield* nextSignal(connection, Duration.millis(Math.max(wake, 0)));
          if (Option.isNone(signal)) {
            continue;
          }
          if (signal.value._tag === 'closed') {
            const { code, reason } = signal.value;
            socket = undefined;
            if (code === CLOSE_LEAVE) {
              return { _tag: 'complete', reason: `closed by RealtimeKit: ${reason}` };
            }
            if (code === 4403 || code === 4409) {
              return yield* Effect.fail(callsFailure('RealtimeKit closed the agent.', { code, reason }));
            }
            // A queue overflow lost events: only a fresh connection can follow.
            return { _tag: 'reconnect', fresh: reason === 'queue_overflow' };
          }
          lastSignalAt = yield* Clock.currentTimeMillis;
          const outcome = yield* handleMessage(signal.value.text, pending);
          if (Option.isSome(outcome)) {
            return outcome.value;
          }
        }
      });

    /** A fresh subscription, then the roster; completes the listener when no human is in the call. */
    const start = Effect.gen(function* () {
      const connection = yield* subscribeFresh;
      yield* readRoster;
      // A join that arrived while the roster was read counts before the call is judged empty.
      while (humans.size === 0) {
        const queued = yield* Queue.poll(signals);
        if (Option.isNone(queued)) {
          break;
        }
        if (queued.value._tag === 'message' && queued.value.connection === connection) {
          const outcome = yield* handleMessage(queued.value.text, {});
          if (Option.isSome(outcome) && outcome.value._tag === 'complete') {
            return Option.none<number>();
          }
        }
      }
      return humans.size === 0 ? Option.none<number>() : Option.some(connection);
    });

    /**
     * Continues after a drop: resumes within the grace period from `droppedAt`, else connects afresh and yields the gap
     * from `gapFrom`, the last signal received. `rosterAfterResume` re-reads the humans a new listener does not know.
     */
    const recover = ({
      droppedAt,
      gapFrom,
      rosterAfterResume = false,
    }: {
      droppedAt?: number;
      gapFrom: number;
      rosterAfterResume?: boolean;
    }) =>
      Effect.gen(function* () {
        if (droppedAt !== undefined) {
          const resumed = yield* resume(droppedAt);
          if (Option.isSome(resumed)) {
            if (rosterAfterResume) {
              yield* readRoster;
              return humans.size === 0 ? Option.none<number>() : resumed;
            }
            return resumed;
          }
        }
        const connection = yield* start;
        if (Option.isSome(connection)) {
          const to = yield* Clock.currentTimeMillis;
          yield* Queue.offer(output, { _tag: 'TranscriptGap', from: isoTime(gapFrom), to: isoTime(to) });
        }
        return connection;
      });

    const run = Effect.gen(function* () {
      let connection = previous
        ? yield* recover({ droppedAt: previous.closedAt, gapFrom: previous.lastSignalAt, rosterAfterResume: true })
        : yield* start;
      while (Option.isSome(connection)) {
        const outcome = yield* pump(connection.value);
        if (outcome._tag === 'complete') {
          log.info('agent listener complete', { meetingId, reason: outcome.reason });
          return;
        }

        const droppedAt = yield* Clock.currentTimeMillis;
        const gapFrom = lastSignalAt;
        if (outcome.fresh) {
          closeCurrent(CLOSE_LEAVE, 'reconnecting afresh');
          connection = yield* recover({ gapFrom });
        } else {
          // Not 1000: RealtimeKit keeps a resumable close for the grace period.
          closeCurrent(CLOSE_RESUMABLE, 'reconnecting');
          connection = yield* recover({ droppedAt, gapFrom });
        }
      }
      log.info('no human in the call; agent left', { meetingId });
    });

    // A stopped consumer, such as a process whose listening window ended, closes resumably and parks the socket for the
    // meeting's next listener; if none comes within the grace period the agent leaves then. Every other way out closes
    // with 1000, so the agent leaves at once and its billed minutes stop.
    yield* run.pipe(
      Effect.onExit((exit) =>
        Effect.gen(function* () {
          if (Exit.hasInterrupts(exit) && socket && connectionId) {
            parked.set(meetingId, {
              grant,
              connectionId,
              closedAt: yield* Clock.currentTimeMillis,
              lastSignalAt,
              peers,
            });
            closeCurrent(CLOSE_RESUMABLE, 'listener paused');
          } else {
            closeCurrent(CLOSE_LEAVE, 'listener ended');
          }
        }),
      ),
    );
  });

/**
 * `CallsService` for EDGE: listens to a meeting through RealtimeKit's agent WebSocket, opened from the process's host
 * with an agent token from calls-service. A process on EDGE never joins a call, so `joinRoom` fails with `NotSupported`.
 * Keep one instance for the process's life: a listener its consumer stops parks the socket here, and the meeting's next
 * `transcript` resumes it.
 */
export const makeEdgeCallsService = (options: EdgeCallsServiceOptions): CallsService.Client => {
  const parked = new Map<string, Parked>();
  return {
    joinRoom: () =>
      Effect.fail(
        callFailure(
          new CallsService.NotSupportedError({ message: 'A process on EDGE listens to a call and never joins one.' }),
        ),
      ),

    findMeeting: ({ roomId }) => options.backend.findMeeting(roomId).pipe(Effect.map(CallsService.toMeetingId)),

    participants: ({ meetingId }) => options.backend.participants(meetingId).pipe(Effect.map((roster) => [...roster])),

    transcript: ({ meetingId }) =>
      Stream.callback<CallsService.TranscriptEvent, Service.CallError>((output) =>
        listen({ ...options, meetingId, output, parked }).pipe(
          Effect.matchCauseEffect({
            onSuccess: () => Queue.end(output),
            onFailure: (cause) => Queue.failCause(output, cause),
          }),
          Effect.forkScoped,
        ),
      ),
  };
};
