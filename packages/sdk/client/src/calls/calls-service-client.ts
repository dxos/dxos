//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { type Context } from '@dxos/context';
import { type EdgeHttpClient } from '@dxos/edge-client/http';
import { EdgeCallFailedError } from '@dxos/protocols';

/** What a device needs to join a call room's RealtimeKit meeting. */
export type JoinCallRoomRequest = {
  /** DXN of the object anchoring the call (e.g. a Meeting); also the meeting title. */
  roomId: string;
  /** A meeting of the room to join; omitted for the room's oldest. */
  meetingId?: string;
  /** The joining device's key (`customParticipantId`), which peers key its tracks by. */
  deviceKey: string;
  /**
   * Names a voice this identity presents as a participant of its own: calls-service names it `<identityDid>/<guestName>`
   * rather than by the DID alone. `deviceKey` is then an id of the caller's choosing, never the real device's.
   */
  guestName?: string;
};

export type JoinCallResponse = {
  /** RealtimeKit meeting id. */
  meetingId: string;
  /** Participant token for `RealtimeKitClient.init`, short-lived. */
  authToken: string;
};

/** What a device names to start or stop a meeting's listener. */
export type MeetingListenerRequest = {
  /** The RealtimeKit meeting of the call; calls-service reads the space from its title. */
  meetingId: string;
  /** URI of the Meeting object whose transcript the listener writes; it must be in the call's space. */
  meeting: string;
};

/** One participant in a meeting's live session, as RealtimeKit's session REST API lists it. */
export type LiveMeetingParticipant = {
  /** `custom_participant_id`: the joining device's key, or an agent's reserved id. */
  deviceKey?: string;
  /** RealtimeKit's `display_name`: the identity DID calls-service set, or `<identityDid>/<label>` for a guest. */
  name?: string;
};

export type StartMeetingListenerResponse = {
  /** The listener process on EDGE: the same one for every device until a stop. */
  pid: string;
};

export type StopMeetingListenerResponse = {
  /** The listener processes told to stop. */
  stopped: readonly string[];
};

const StartMeetingListenerResponse = Schema.Struct({ pid: Schema.String });
const StopMeetingListenerResponse = Schema.Struct({ stopped: Schema.Array(Schema.String) });

const Meeting = Schema.Struct({
  id: Schema.String,
  title: Schema.optional(Schema.String),
  created_at: Schema.optional(Schema.String),
});
type Meeting = typeof Meeting.Type;
const Participant = Schema.Struct({ id: Schema.String, custom_participant_id: Schema.optional(Schema.String) });
const Token = Schema.Struct({ token: Schema.String });
const ActiveSession = Schema.Struct({ id: Schema.String });
const SessionParticipants = Schema.Struct({
  participants: Schema.Array(
    Schema.Struct({
      custom_participant_id: Schema.optional(Schema.NullOr(Schema.String)),
      display_name: Schema.optional(Schema.NullOr(Schema.String)),
      left_at: Schema.optional(Schema.NullOr(Schema.String)),
      peer_events: Schema.optional(Schema.Array(Schema.Struct({ peer_id: Schema.String, event_name: Schema.String }))),
    }),
  ),
});
type SessionParticipant = (typeof SessionParticipants.Type)['participants'][number];

/**
 * Whether a session participant is in the call now: one of its connections joined and has not left. Its `left_at` is
 * not enough: when a connection replaces another before the old one leaves (the agent reconnecting), the row takes the
 * old connection's leave time while the new one is still in the call.
 */
const isLive = ({ left_at, peer_events }: SessionParticipant): boolean => {
  if (!peer_events) {
    return left_at == null;
  }
  const left = new Set(
    peer_events.filter(({ event_name }) => event_name === 'PEER_LEAVING').map(({ peer_id }) => peer_id),
  );
  return peer_events.some(({ event_name, peer_id }) => event_name === 'PEER_JOINING' && !left.has(peer_id));
};

const listenerPath = (meetingId: string) => `/meetings/${encodeURIComponent(meetingId)}/listener`;

/** Participants fetched per page when looking one up. */
const PARTICIPANTS_PAGE_SIZE = 100;

/** Upper bound on participant pages scanned, so a pathological meeting cannot stall a join. */
const MAX_PARTICIPANT_PAGES = 10;

/** The meeting a join settled on, and whether the join created it. */
type JoinedMeeting = { meetingId: string; created: boolean };

/**
 * Client for EDGE's calls-service, which proxies the RealtimeKit REST API (`<edge>/calls/realtimekit/*`) and adds the
 * API token, our preset and a short token lifetime. It finds, creates and joins meetings; a room's meeting is its oldest
 * active meeting titled after the room.
 */
export class CallsServiceClient {
  #edgeClient: Pick<EdgeHttpClient, 'request'>;

  constructor(edgeClient: Pick<EdgeHttpClient, 'request'>) {
    this.#edgeClient = edgeClient;
  }

  /**
   * Joins a call room's meeting as this device: the given one, else the oldest active meeting titled after the room,
   * created when there is none, so joiners that raced to an empty room converge. Refuses a given meeting that is not
   * one of the room's.
   */
  async joinCallRoom(
    ctx: Context,
    { roomId, meetingId, deviceKey, guestName }: JoinCallRoomRequest,
  ): Promise<JoinCallResponse> {
    const meetings = await this.#listMeetings(ctx, roomId);
    if (meetingId !== undefined && !meetings.some((meeting) => meeting.id === meetingId)) {
      throw new Error(`Meeting ${meetingId} is not an active meeting of this room.`);
    }
    const meeting =
      meetingId === undefined ? await this.#oldestOrCreate(ctx, roomId, meetings) : { meetingId, created: false };
    return {
      meetingId: meeting.meetingId,
      authToken: await this.#mintParticipantToken(ctx, meeting, deviceKey, guestName),
    };
  }

  /** Joins the identity's one-person meeting, where live transcription runs with nobody else in the room. */
  async joinTranscription(ctx: Context, identityDid: string): Promise<JoinCallResponse> {
    const title = `transcription:${identityDid}`;
    const meeting = await this.#oldestOrCreate(ctx, title, await this.#listMeetings(ctx, title));
    return { meetingId: meeting.meetingId, authToken: await this.#mintParticipantToken(ctx, meeting, identityDid) };
  }

  /** The room's meeting, the oldest active one titled after the room, without creating one or adding a participant. */
  async findCallRoomMeeting(ctx: Context, roomId: string): Promise<string | undefined> {
    const [oldest] = await this.#listMeetings(ctx, roomId);
    return oldest?.id;
  }

  /**
   * Starts the meeting's listener: calls-service spawns the Meeting object's participant process on EDGE, or reuses the
   * one running, and tells it to listen to the call. Every device that asks reaches the same process. Refused (403)
   * unless this identity is a member of the call's space and the Meeting object is in it.
   */
  async startMeetingListener(
    ctx: Context,
    { meetingId, meeting }: MeetingListenerRequest,
  ): Promise<StartMeetingListenerResponse> {
    return this.#call(ctx, StartMeetingListenerResponse, 'POST', listenerPath(meetingId), { meeting });
  }

  /** Stops the meeting's listener, whichever device started it, so its agent leaves the call. */
  async stopMeetingListener(
    ctx: Context,
    { meetingId, meeting }: MeetingListenerRequest,
  ): Promise<StopMeetingListenerResponse> {
    // In the query: a DELETE's body is not reliably forwarded.
    const query = new URLSearchParams({ meeting });
    return this.#call(ctx, StopMeetingListenerResponse, 'DELETE', `${listenerPath(meetingId)}?${query}`);
  }

  /**
   * Who is in the meeting now, the agent included; undefined when calls-service cannot say, because it does not proxy
   * session reads or RealtimeKit refused one. The session API carries no media state and no hidden flag.
   */
  async listMeetingParticipants(ctx: Context, meetingId: string): Promise<LiveMeetingParticipant[] | undefined> {
    let session: { id: string } | null;
    try {
      session = await this.#call(
        ctx,
        Schema.NullOr(ActiveSession),
        'GET',
        `/meetings/${encodeURIComponent(meetingId)}/active-session`,
      );
    } catch (error) {
      // calls-service answers 404 for a route it does not proxy, and 502 for any RealtimeKit refusal, a rate limit or an
      // outage included, so neither is an empty room.
      if (error instanceof EdgeCallFailedError && (error.status === 404 || error.status === 502)) {
        return undefined;
      }
      throw error;
    }
    // calls-service answers null for a meeting nobody is in.
    if (!session) {
      return [];
    }
    const live: LiveMeetingParticipant[] = [];
    for (let page = 1; page <= MAX_PARTICIPANT_PAGES; page++) {
      const query = new URLSearchParams({
        page_no: String(page),
        per_page: String(PARTICIPANTS_PAGE_SIZE),
        include_peer_events: 'true',
      });
      const { participants } = await this.#call(
        ctx,
        SessionParticipants,
        'GET',
        `/sessions/${encodeURIComponent(session.id)}/participants?${query}`,
      );
      // A session lists everyone who joined it; only those still connected are in the call.
      for (const participant of participants) {
        if (isLive(participant)) {
          live.push({
            ...(participant.custom_participant_id != null && { deviceKey: participant.custom_participant_id }),
            ...(participant.display_name != null && { name: participant.display_name }),
          });
        }
      }
      if (participants.length < PARTICIPANTS_PAGE_SIZE) {
        break;
      }
    }
    return live;
  }

  /** How many are in the meeting now, the agent included; undefined when calls-service cannot say. */
  async countMeetingParticipants(ctx: Context, meetingId: string): Promise<number | undefined> {
    return (await this.listMeetingParticipants(ctx, meetingId))?.length;
  }

  /** The active meetings titled exactly `title`, oldest first; RealtimeKit's search also matches longer titles. */
  async #listMeetings(ctx: Context, title: string): Promise<readonly Meeting[]> {
    const query = new URLSearchParams({ search: title, status: 'ACTIVE', per_page: '50' });
    const meetings = await this.#call(ctx, Schema.Array(Meeting), 'GET', `/meetings?${query}`);
    return (
      meetings
        .filter((meeting) => meeting.title === title)
        // A meeting with no creation time sorts last and ties break on the id, so every device picks the same oldest.
        .toSorted(
          (left, right) =>
            (left.created_at ?? '\uffff').localeCompare(right.created_at ?? '\uffff') ||
            left.id.localeCompare(right.id),
        )
    );
  }

  async #oldestOrCreate(ctx: Context, title: string, meetings: readonly Meeting[]): Promise<JoinedMeeting> {
    const [oldest] = meetings;
    return oldest
      ? { meetingId: oldest.id, created: false }
      : { meetingId: (await this.#call(ctx, Meeting, 'POST', '/meetings', { title })).id, created: true };
  }

  /**
   * RealtimeKit expects one participant per user per meeting, reused across sessions, so a returning participant gets a
   * fresh token rather than a second roster entry with the same id.
   */
  async #mintParticipantToken(
    ctx: Context,
    { meetingId, created }: JoinedMeeting,
    participantId: string,
    guestName?: string,
  ): Promise<string> {
    const meeting = `/meetings/${encodeURIComponent(meetingId)}`;
    // A meeting just created has no participants to look through.
    const existing = created ? undefined : await this.#findParticipant(ctx, meeting, participantId);
    const { token } = existing
      ? await this.#call(ctx, Token, 'POST', `${meeting}/participants/${encodeURIComponent(existing)}/token`, {})
      : await this.#call(ctx, Token, 'POST', `${meeting}/participants`, {
          custom_participant_id: participantId,
          ...(guestName === undefined ? {} : { guest_name: guestName }),
        });
    return token;
  }

  async #findParticipant(ctx: Context, meeting: string, participantId: string): Promise<string | undefined> {
    for (let page = 1; page <= MAX_PARTICIPANT_PAGES; page++) {
      const query = new URLSearchParams({ page_no: String(page), per_page: String(PARTICIPANTS_PAGE_SIZE) });
      const participants = await this.#call(ctx, Schema.Array(Participant), 'GET', `${meeting}/participants?${query}`);
      const match = participants.find((participant) => participant.custom_participant_id === participantId);
      if (match || participants.length < PARTICIPANTS_PAGE_SIZE) {
        return match?.id;
      }
    }
    return undefined;
  }

  async #call<S extends Schema.ConstraintDecoder<unknown>>(
    ctx: Context,
    schema: S,
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<S['Type']> {
    const data = await this.#edgeClient.request(ctx, `/calls/realtimekit${path}`, { method, body });
    return Schema.decodeUnknownSync(schema)(data);
  }
}
