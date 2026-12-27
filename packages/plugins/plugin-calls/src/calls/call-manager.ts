//
// Copyright 2025 DXOS.org
//

import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import { Event, scheduleTask, synchronized } from '@dxos/async';
import { type RealtimeKitSessionApi } from '@dxos/av';
import { type JoinCallResponse, type JoinCallRoomRequest, type LiveMeetingParticipant } from '@dxos/client/calls';
import { type SpaceMember } from '@dxos/client/echo';
import { Context, Resource } from '@dxos/context';
import { generateName } from '@dxos/display-name';
import * as AtomEx from '@dxos/effect/AtomEx';
import { type Identity } from '@dxos/halo';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { type ContentBlock } from '@dxos/types';
import { isNonNullable } from '@dxos/util';

import { CallsService, type MediaService } from '#types';

import {
  CallSimulation,
  type SimulatedAvatarRenderer,
  type SimulatedCall,
  type SimulatedParticipantHandle,
  type SimulatedParticipantProps,
  type SimulatedUtterance,
  isSimulatedId,
  mergeSimulation,
} from './call-simulation.ts';
import { fromLiveParticipants, toCallUsers } from './participants.ts';
import {
  type ActivityPayload,
  type AgentExpectation,
  type AgentTransition,
  type CallState,
  type CloseReason,
  type MediaStats,
  type RemoteTrackKey,
  type TrackKind,
  type UserState,
  remoteTrackKey,
} from './types.ts';

export type GlobalState = {
  call: CallState;
  /** The device's call, as `MediaService` reports it. */
  media: MediaService.MediaState;
  /** Local and remote tracks, simulated participants' included. */
  tracks: MediaService.MediaTracks;
};

/** What the manager itself knows of the call; the rest is `MediaService`'s. */
type ManagerState = {
  roomId?: string;
  /** Set as soon as a join starts, so this device's tiles show at once. */
  joined: boolean;
  raisedHand: boolean;
  /** This device, whose tile is self. */
  deviceKey?: string;
  displayName?: string;
};

/** The roster the lobby last read for each room it counted; undefined when calls-service could not say. */
type LobbyRosters = Readonly<Record<string, readonly CallsService.Participant[] | undefined>>;

/** Resolves a room's meeting and mints this device's participant token (`CallsServiceClient.joinCallRoom`). */
export type JoinCallRoom = (request: JoinCallRoomRequest) => Promise<JoinCallResponse>;

export type CallManagerOptions = {
  registry: Registry.AtomRegistry;
  /** The local HALO identity and its devices; the current device is this participant. */
  identity: Pick<Identity.ServiceApi, 'subscribe' | 'getDevicesSnapshot'>;
  /** The room's meeting, the oldest active one, without creating one (`CallsServiceClient.findCallRoomMeeting`). */
  findRoomMeeting: (roomId: string) => Promise<string | undefined>;
  /** Who is in the meeting now; undefined when calls-service cannot say (`listMeetingParticipants` of the client). */
  listMeetingParticipants: (meetingId: string) => Promise<readonly LiveMeetingParticipant[] | undefined>;
  /** The device's one SDK session, whose own-speech transcript the manager re-emits. */
  session: RealtimeKitSessionApi;
  /** The device's media; shared, so the manager neither opens nor closes it. */
  media: MediaService.Service;
  /** Resolves the room's meeting, creating it if the room has none, and mints a token for it. */
  joinRoom: JoinCallRoom;
  /** The members of the room's space, which name a participant before its presence arrives (see `toCallUsers`). */
  members?: (roomId: string) => Atom.Atom<readonly Pick<SpaceMember, 'identity'>[]>;
};

/** When a device still alone in its meeting asks calls-service for the room's meeting again, after joining. */
const ROOM_MEETING_RECHECKS = [5_000, 15_000];

/** How long the lobby trusts the room's meeting it resolved; a room changes meeting only when the old one ends. */
const PEEK_MEETING_TTL = 60_000;

/**
 * How long the agent's tile shows it joining or leaving before RealtimeKit's roster is taken as the truth. A start
 * waits up to 30 s for the device's meeting before it asks calls-service, which then starts the listener on EDGE.
 */
export const AGENT_TRANSITION_TIMEOUT = 60_000;

/**
 * Top level manager for call state: joins a room's RealtimeKit meeting and renders it from `MediaService`.
 */
export class CallManager extends Resource implements AtomEx.Owner {
  static readonly #finalizer = new FinalizationRegistry<() => void>((unmount) => unmount());

  public readonly roomJoined = new Event<{ roomId?: string }>();
  public readonly left = new Event<string>();
  /** Each scripted line of a simulated call as it starts playing (see `simulate`). */
  public readonly simulatedUtterance = new Event<SimulatedUtterance>();
  /** This device's own speech in the live call, transcribed by RealtimeKit: final segments only, in spoken order. */
  public readonly transcript = new Event<ContentBlock.Transcript>();

  readonly [AtomEx.OwnerId]: AtomEx.Owner[typeof AtomEx.OwnerId];

  // The manager's own writable state, owned so it lives as long as the manager: a registry drops a writable atom
  // nothing subscribes to, and the manager reads these imperatively as well.
  readonly #own: Atom.Writable<ManagerState>;
  /** A harness's deterministic state, which replaces the live call while set (see `_setState`). */
  readonly #seed: Atom.Writable<GlobalState | undefined>;
  /** The latest snapshot of the simulated participants (see `simulate`), which the live call merges in. */
  readonly #simulated: Atom.Writable<SimulatedCall | undefined>;
  /** Participants this device does not play: a choice of the local user that no one else sees. */
  readonly #silenced: Atom.Writable<ReadonlySet<string>>;
  /**
   * The roster the lobby's last count read: the lobby shows its length, and a join renders it as tiles with no media
   * until RealtimeKit's own roster arrives, so joining asks calls-service for nobody again.
   */
  readonly #lobbyRosters: Atom.Writable<LobbyRosters>;
  /** The agent this device expects to join or leave until RealtimeKit's roster shows it (see `expectAgent`). */
  readonly #agentExpected: Atom.Writable<AgentTransition | undefined>;

  /** The live call: the manager's own state over `MediaService`'s atoms, with any simulated participants merged in. */
  readonly #live = Atom.make((get): GlobalState => {
    const own = get(this.#own);
    const media = get(this._media.state);
    const localUser = toLocalUser(own, media);
    const self = own.joined ? localUser : undefined;
    // Before the session connects RealtimeKit lists nobody, so the lobby's roster stands in for it.
    const participants =
      own.joined && own.roomId !== undefined && media.connection !== 'joined'
        ? (get(this.#lobbyRosters)[own.roomId] ?? [])
        : get(this._media.remoteParticipants);
    const state: GlobalState = {
      call: {
        roomId: own.roomId,
        joined: own.joined,
        raisedHand: own.raisedHand,
        self,
        users: toCallUsers({
          participants,
          presence: get(this._media.presence),
          activeSpeaker: get(this._media.activeSpeaker),
          self,
          members: own.roomId !== undefined && this._members ? get(this._members(own.roomId)) : undefined,
          agent: own.joined ? get(this.#agentExpected) : undefined,
        }),
        activities: get(this._media.activities),
      },
      media,
      tracks: get(this._media.tracks),
    };
    const simulated = get(this.#simulated);
    return simulated ? mergeSimulation(state, simulated, localUser) : state;
  });

  private readonly _stateAtom = Atom.make((get) => get(this.#seed) ?? get(this.#live));

  // Derived atoms for reactive subscriptions.
  private readonly _roomIdAtom = Atom.make((get) => get(this._stateAtom).call.roomId);
  private readonly _raisedHandAtom = Atom.make((get) => get(this._stateAtom).call.raisedHand ?? false);
  private readonly _joinedAtom = Atom.make((get) => get(this._stateAtom).call.joined ?? false);
  private readonly _selfAtom = Atom.make((get) => get(this._stateAtom).call.self);
  private readonly _usersAtom = Atom.make((get) => get(this._stateAtom).call.users ?? []);
  private readonly _audioEnabledAtom = Atom.make((get) => get(this._stateAtom).media.audio);
  private readonly _videoEnabledAtom = Atom.make((get) => get(this._stateAtom).media.video);
  private readonly _screensharingAtom = Atom.make((get) => get(this._stateAtom).tracks.screenshareTrack !== undefined);
  private readonly _localVideoStreamAtom = Atom.make((get) => get(this._stateAtom).tracks.videoStream);
  private readonly _screenshareVideoStreamAtom = Atom.make((get) => get(this._stateAtom).tracks.screenshareVideoStream);
  private readonly _noStreamAtom = Atom.make<MediaStream | undefined>(() => undefined);
  private readonly _audioTracksToPlayAtom = Atom.make((get) => {
    const state = get(this._stateAtom);
    const silenced = get(this.#silenced);
    return (state.call.users ?? [])
      .map((user: UserState) =>
        user.id && user.tracks?.audioEnabled && !silenced.has(user.id)
          ? state.tracks.pulledAudioTracks[remoteTrackKey(user.id, 'audio')]
          : undefined,
      )
      .filter(isNonNullable);
  });
  private readonly _videoStreamAtomFamily = Atom.family<RemoteTrackKey, Atom.Atom<MediaStream | undefined>>((key) =>
    Atom.make((get) => get(this._stateAtom).tracks.pulledVideoStreams[key]),
  );
  private readonly _lobbyCountAtomFamily = Atom.family((roomId: string) =>
    Atom.make((get) => get(this.#lobbyRosters)[roomId]?.length ?? 0),
  );
  private readonly _activityAtomFamily = Atom.family<string, Atom.Atom<ActivityPayload | undefined>>((key) =>
    Atom.make((get) => get(this._stateAtom).call.activities?.[key]),
  );

  // Bumped by every `join()` and `leave()`; a join holding a stale generation was superseded and must not finalize.
  #joinGeneration = 0;
  /** The live call's meeting and the context its listeners are bound to, replaced on a meeting switch or rejoin. */
  #meetingId?: string;
  #callCtx?: Context;
  /** The simulated participants (see `simulate`), and the context their listeners are bound to. */
  #simulation?: { call: CallSimulation; ctx: Context };
  /** Ends the current agent expectation's roster watch and timeout. */
  #agentWatch?: () => void;

  private readonly _session: RealtimeKitSessionApi;
  private readonly _media: MediaService.Service;
  private readonly _joinRoom: JoinCallRoom;
  private readonly _findRoomMeeting: CallManagerOptions['findRoomMeeting'];
  private readonly _listMeetingParticipants: CallManagerOptions['listMeetingParticipants'];
  private readonly _members: CallManagerOptions['members'];
  /** The room's meeting the lobby last counted, so each count is two calls-service requests rather than three. */
  #peekMeeting?: { roomId: string; meetingId: string; resolved: number };

  //
  // Derived atoms for reactive UI subscriptions.
  //

  /** Derived atom for roomId. */
  get roomIdAtom(): Atom.Atom<string | undefined> {
    return this._roomIdAtom;
  }

  /** Derived atom for raisedHand. */
  get raisedHandAtom(): Atom.Atom<boolean> {
    return this._raisedHandAtom;
  }
  /** Derived atom for joined. */
  get joinedAtom(): Atom.Atom<boolean> {
    return this._joinedAtom;
  }

  /** Current joined state (synchronous read for imperative callers, e.g. join-after-leave). */
  get joined(): boolean {
    return this._registry.get(this._joinedAtom);
  }

  /** This device's tile while it is in the call. */
  get selfAtom(): Atom.Atom<UserState | undefined> {
    return this._selfAtom;
  }
  /** The call's tiles: RealtimeKit's roster with each participant's shared presence, then self (see `toCallUsers`). */
  get usersAtom(): Atom.Atom<UserState[]> {
    return this._usersAtom;
  }

  /** Derived atom for whether the microphone is enabled. */
  get audioEnabledAtom(): Atom.Atom<boolean> {
    return this._audioEnabledAtom;
  }

  /** Derived atom for whether the camera is enabled. */
  get videoEnabledAtom(): Atom.Atom<boolean> {
    return this._videoEnabledAtom;
  }

  /** Derived atom for whether screen sharing is active. */
  get screensharingAtom(): Atom.Atom<boolean> {
    return this._screensharingAtom;
  }

  /** Derived atom for the local camera video stream. */
  get localVideoStreamAtom(): Atom.Atom<MediaStream | undefined> {
    return this._localVideoStreamAtom;
  }

  /** Derived atom for the local screenshare video stream. */
  get screenshareVideoStreamAtom(): Atom.Atom<MediaStream | undefined> {
    return this._screenshareVideoStreamAtom;
  }

  /** Derived atom for audioTracksToPlay. */
  get audioTracksToPlayAtom(): Atom.Atom<MediaStreamTrack[]> {
    return this._audioTracksToPlayAtom;
  }

  /** Ids of the participants this device does not play (see `setSilenced`). */
  get silencedAtom(): Atom.Atom<ReadonlySet<string>> {
    return this.#silenced;
  }

  /** Stops or resumes playing a participant's sound on this device; the participant and the others hear no change. */
  setSilenced(id: string, silenced: boolean): void {
    const next = new Set(this._registry.get(this.#silenced));
    if (silenced) {
      next.add(id);
    } else {
      next.delete(id);
    }
    this._registry.set(this.#silenced, next);
  }

  /**
   * How many the lobby's last count found in the room's meeting: 0 until a count for `roomId` resolves, and when
   * calls-service cannot say.
   */
  lobbyCountAtom(roomId: string): Atom.Atom<number> {
    return this._lobbyCountAtomFamily(roomId);
  }

  /** Returns the full state atom for reactive subscriptions. */
  get stateAtom(): Atom.Atom<GlobalState> {
    return this._stateAtom;
  }

  /** Returns a derived atom for a participant's camera or screenshare; a no-op atom when there is no participant. */
  videoStreamAtom(
    deviceKey: string | undefined,
    kind: Exclude<TrackKind, 'audio'>,
  ): Atom.Atom<MediaStream | undefined> {
    return deviceKey !== undefined ? this._videoStreamAtomFamily(remoteTrackKey(deviceKey, kind)) : this._noStreamAtom;
  }

  /** Returns a derived atom for an activity by key. */
  activityAtom(key: string): Atom.Atom<ActivityPayload | undefined> {
    return this._activityAtomFamily(key);
  }

  setRoomId(roomId: string): void {
    // The live call keeps its room until it ends.
    if (this._registry.get(this.#own).joined) {
      log.verbose('joined to a different room', { roomId });
      return;
    }
    this.#updateOwn({ roomId });
  }

  setRaisedHand(raisedHand: boolean): void {
    this.#updateOwn({ raisedHand });
    void this._media.setPresence({ raisedHand }).catch((error) => log.catch(error));
  }

  /** Sets a call-wide value in the meeting's session store; last write wins. */
  setActivity(key: string, payload: ActivityPayload): void {
    void this._media.setActivity(key, payload).catch((error) => log.catch(error));
  }

  /**
   * Shows the meeting's agent joining or leaving at once, for a listener this device started or stopped: a Kai tile
   * marked joining until RealtimeKit lists the agent, or the agent's tile marked leaving until RealtimeKit drops it. A
   * roster that has not caught up within `AGENT_TRANSITION_TIMEOUT` is taken as the truth, and so is a later
   * expectation; `cancel` (a start or stop that failed) clears it at once. Only this device shows it, and only in a call.
   */
  expectAgent(transition: AgentTransition): AgentExpectation {
    this.#endAgentExpectation();
    if (!this.joined) {
      return { cancel: () => {} };
    }
    let ended = false;
    const end = () => {
      if (!ended) {
        ended = true;
        this.#endAgentExpectation();
      }
    };
    const timeout = setTimeout(end, AGENT_TRANSITION_TIMEOUT);
    // Set before the roster is read, so a roster that already shows the outcome clears it at once.
    this._registry.set(this.#agentExpected, transition);
    let unsubscribe: (() => void) | undefined;
    this.#agentWatch = () => {
      ended = true;
      clearTimeout(timeout);
      unsubscribe?.();
    };
    unsubscribe = this._registry.subscribe(
      this._media.remoteParticipants,
      (participants) => {
        const listed = participants.some(({ device }) => CallsService.isAgentParticipant(device));
        if (listed === (transition === 'joining')) {
          end();
        }
      },
      { immediate: true },
    );
    if (ended) {
      unsubscribe();
    }
    return { cancel: end };
  }

  #endAgentExpectation(): void {
    this.#agentWatch?.();
    this.#agentWatch = undefined;
    this._registry.set(this.#agentExpected, undefined);
  }

  turnAudioOn(): Promise<void> {
    return this._media.setAudio(true);
  }

  turnAudioOff(): Promise<void> {
    return this._media.setAudio(false);
  }

  turnVideoOn(): Promise<void> {
    return this._media.setVideo(true);
  }

  turnVideoOff(): Promise<void> {
    return this._media.setVideo(false);
  }

  turnScreenshareOn(): Promise<void> {
    return this._media.setScreenShare(true);
  }

  turnScreenshareOff(): Promise<void> {
    return this._media.setScreenShare(false);
  }

  /** Send-side WebRTC stats of the live call, for the debug panel. */
  getStats(): Promise<MediaStats> {
    return this._media.getStats();
  }

  private readonly _registry: Registry.AtomRegistry;
  private readonly _haloIdentity: CallManagerOptions['identity'];

  constructor({
    registry,
    identity,
    session,
    media,
    joinRoom,
    findRoomMeeting,
    listMeetingParticipants,
    members,
  }: CallManagerOptions) {
    super();
    this._registry = registry;
    this[AtomEx.OwnerId] = { registry, finalizer: CallManager.#finalizer };
    this.#own = AtomEx.makeOwned(this, Atom.make<ManagerState>({ joined: false, raisedHand: false }));
    this.#seed = AtomEx.makeOwned(this, Atom.make<GlobalState | undefined>(undefined));
    this.#simulated = AtomEx.makeOwned(this, Atom.make<SimulatedCall | undefined>(undefined));
    this.#silenced = AtomEx.makeOwned(this, Atom.make<ReadonlySet<string>>(new Set<string>()));
    this.#lobbyRosters = AtomEx.makeOwned(this, Atom.make<LobbyRosters>({}));
    this.#agentExpected = AtomEx.makeOwned(this, Atom.make<AgentTransition | undefined>(undefined));
    this._haloIdentity = identity;
    this._session = session;
    this._media = media;
    this._joinRoom = joinRoom;
    this._findRoomMeeting = findRoomMeeting;
    this._listMeetingParticipants = listMeetingParticipants;
    this._members = members;
  }

  protected override async _open(): Promise<void> {
    const unsubscribe = this._haloIdentity.subscribe((identity) => {
      if (Option.isSome(identity)) {
        const displayName = identity.value.displayName ?? generateName(identity.value.identityKey ?? '');
        this.#updateOwn({ displayName });
        void this._media.setPresence({ name: displayName }).catch((error) => log.catch(error));
      }
      this.#updateOwn({
        deviceKey: this._haloIdentity.getDevicesSnapshot().find((device) => device.current)?.key,
      });
    });
    this._ctx.onDispose(() => unsubscribe());
  }

  protected override async _close(): Promise<void> {
    this.#endAgentExpectation();
    await this.#endSimulation();
    await this.#disconnect();
  }

  /**
   * How many are in the room's meeting now, for the lobby; undefined when calls-service cannot say. The roster read is
   * kept for `lobbyCountAtom` and for the tiles of a join that follows.
   */
  async peek(roomId: string): Promise<number | undefined> {
    const cached = this.#peekMeeting;
    let meetingId =
      cached?.roomId === roomId && Date.now() - cached.resolved < PEEK_MEETING_TTL ? cached.meetingId : undefined;
    if (!meetingId) {
      meetingId = await this._findRoomMeeting(roomId);
      // A room with no meeting yet is not cached, so the first joiner's meeting is counted on the next poll.
      this.#peekMeeting = meetingId ? { roomId, meetingId, resolved: Date.now() } : undefined;
    }
    const live = meetingId ? await this._listMeetingParticipants(meetingId) : [];
    const participants = live && fromLiveParticipants(live);
    // A count that resolves once the call has connected is older than RealtimeKit's roster.
    if (this.#meetingId === undefined) {
      this._registry.update(this.#lobbyRosters, (rosters) => ({ ...rosters, [roomId]: participants }));
    }
    return live?.length;
  }

  /**
   * Test seam: replaces the network with participants played from video files (see `CallSimulation`).
   * While set, `join` stays local — no SFU session — so a call renders with no EDGE reachable.
   * Pass `undefined` to remove them. `transcript` lines are emitted on `simulatedUtterance` as they play.
   * `renderAvatar` draws participants with an `avatar`; without it they show their file's picture.
   */
  @synchronized
  async simulate(
    participants: SimulatedParticipantProps[] | undefined,
    transcript?: SimulatedUtterance[],
    renderAvatar?: SimulatedAvatarRenderer,
  ): Promise<void> {
    await this.#endSimulation();
    this._registry.set(this.#simulated, undefined);
    if (participants) {
      const call = new CallSimulation(participants, transcript, renderAvatar);
      await call.open();
      const ctx = new Context();
      call.changed.on(ctx, () => this._registry.set(this.#simulated, call.snapshot()));
      call.spoke.on(ctx, (utterance) => this.simulatedUtterance.emit(utterance));
      this.#simulation = { call, ctx };
      this._registry.set(this.#simulated, call.snapshot());
    }
  }

  /**
   * Test seam: adds one participant to the simulation `simulate` set, for a caller that owns that participant alone
   * (a process per speaker). It is paused until the next `join`, or its handle's `play`, and leaves by its handle.
   */
  async addSimulated(participant: SimulatedParticipantProps): Promise<SimulatedParticipantHandle> {
    const simulation = this.#simulation?.call;
    invariant(simulation, 'a simulated participant needs a simulation: call simulate first');
    return simulation.add(participant);
  }

  // Not `@synchronized`: presence flips to joined at once so the in-call UI shows without waiting for a prior join or
  // a queued teardown to release the lock; `_runJoin` does the serialized work.
  async join(): Promise<void> {
    const simulation = this.#simulation?.call;
    if (simulation) {
      await simulation.join();
      return;
    }

    // A second join would open a second session, and its failure rollback would tear down the live call.
    if (this.joined) {
      return;
    }

    // Validated before the optimistic flip so a missing room cannot leave us marked joined.
    const { roomId } = this._registry.get(this.#own);
    invariant(roomId, 'room id is required to join a call');

    const generation = ++this.#joinGeneration;
    this.#updateOwn({ joined: true });
    try {
      await this._runJoin(generation, roomId);
    } catch (error) {
      // Roll back unless a newer join or leave already owns the state.
      if (generation === this.#joinGeneration) {
        this.#updateOwn({ joined: false });
        try {
          await this._teardown();
        } catch (teardownError) {
          // Best effort: a teardown failure must not mask the join error rethrown below.
          log.catch(teardownError);
        }
      }
      throw error;
    }
  }

  @synchronized
  private async _runJoin(generation: number, roomId: string): Promise<void> {
    // Bail before opening a RealtimeKit meeting if a leave raced in: back-to-back create and destroy with the same
    // participant id leaves the SFU unable to push or pull.
    if (generation !== this.#joinGeneration) {
      return;
    }

    await this.#connect(generation, roomId, undefined);
    if (generation !== this.#joinGeneration) {
      return;
    }

    await this.#convergeOnRoomMeeting(generation, roomId);
    if (generation !== this.#joinGeneration) {
      return;
    }
    this.#scheduleRoomMeetingRechecks(generation, roomId);

    this.roomJoined.emit({ roomId });
  }

  /**
   * Two devices that join an empty room together can each create a meeting. calls-service names the oldest as the
   * room's, and each device checks once it is in its own, when both exist, so the one in the newer moves.
   */
  async #convergeOnRoomMeeting(generation: number, roomId: string): Promise<void> {
    const current = this.#meetingId;
    let oldest: string | undefined;
    try {
      oldest = await this._findRoomMeeting(roomId);
    } catch (error) {
      log.catch(error);
      return;
    }
    if (!oldest || oldest === current || generation !== this.#joinGeneration) {
      return;
    }
    log.info("moving to the room's meeting", { from: current, to: oldest });
    try {
      await this.#connect(generation, roomId, oldest);
    } catch (error) {
      log.catch(error);
      // The room's meeting is unreachable from here, so the call stays in the one it had, unless it has ended since.
      if (generation === this.#joinGeneration) {
        await this.#connect(generation, roomId, current);
      }
    }
  }

  /**
   * RealtimeKit's meeting search can list a racer's new meeting only after this device checked, which would leave the
   * two apart for the whole call, so a device still alone in its meeting asks again. The checks belong to this
   * meeting's context: a leave or a move ends them.
   */
  #scheduleRoomMeetingRechecks(generation: number, roomId: string): void {
    const ctx = this.#callCtx;
    if (!ctx) {
      return;
    }
    for (const delay of ROOM_MEETING_RECHECKS) {
      scheduleTask(ctx, () => this._recheckRoomMeeting(generation, roomId), delay);
    }
  }

  @synchronized
  private async _recheckRoomMeeting(generation: number, roomId: string): Promise<void> {
    if (generation !== this.#joinGeneration || this._registry.get(this._media.remoteParticipants).length > 0) {
      return;
    }
    await this.#convergeOnRoomMeeting(generation, roomId);
  }

  /**
   * Joins the room's meeting through calls-service and `MediaService`, and binds its events; replaces the current one.
   * Runs inside the manager's lock (`_runJoin`, `_reconnect`).
   */
  async #connect(generation: number, roomId: string, meetingId: string | undefined): Promise<void> {
    await this.#disconnect();
    const deviceKey = this._haloIdentity.getDevicesSnapshot().find((device) => device.current)?.key;
    invariant(deviceKey, 'a call needs the current device');
    const ticket = await this._joinRoom({ roomId, meetingId, deviceKey });
    await this._media.join({
      roomId: CallsService.RoomId.make(roomId),
      meetingId: CallsService.MeetingId.make(ticket.meetingId),
      authToken: ticket.authToken,
    });
    // Recorded only once joined, so a failed join is retried rather than taken as already in that meeting.
    this.#meetingId = ticket.meetingId;
    // RealtimeKit's roster has replaced the lobby's, which a reconnect or a later join must not bring back.
    this._registry.set(this.#lobbyRosters, {});

    // A leave during the connect: the pending `_teardown` ends the session; binding would resurrect the call.
    if (generation !== this.#joinGeneration) {
      return;
    }

    const ctx = new Context();
    this.#callCtx = ctx;
    const meeting = this._session.meeting;
    if (meeting) {
      const unsubscribe = meeting.onTranscript((event) => {
        // Every participant receives every speaker's segments; a peer keeps only its own. Revisions precede the
        // final text, and a transcript keeps only what was finally said.
        const text = event.transcript.trim();
        if (event.peerId === meeting.self.id && !event.isPartialTranscript && text.length > 0) {
          this.transcript.emit({ _tag: 'transcript', started: event.date.toISOString(), text });
        }
      });
      ctx.onDispose(unsubscribe);
    }
    this._media.closed.on(ctx, (reason) => this.#onTransportClosed(generation, roomId, reason));
  }

  async #disconnect(): Promise<void> {
    await this.#callCtx?.dispose();
    this.#callCtx = undefined;
    this.#meetingId = undefined;
    await this._media.leave();
  }

  /** RealtimeKit ended the session: leave if the meeting is gone, otherwise reconnect to it. */
  #onTransportClosed(generation: number, roomId: string, reason: CloseReason): void {
    if (generation !== this.#joinGeneration) {
      return;
    }
    log.info('call session closed', { reason });
    if (reason === 'ended') {
      void this.leave().catch((error) => log.catch(error));
    } else {
      void this._reconnect(generation, roomId, this.#meetingId).catch((error) => {
        log.catch(error);
        void this.leave().catch((leaveError) => log.catch(leaveError));
      });
    }
  }

  /** Rejoins `meetingId` after a lost connection. */
  @synchronized
  private async _reconnect(generation: number, roomId: string, meetingId: string | undefined): Promise<void> {
    if (generation !== this.#joinGeneration) {
      return;
    }
    log.info('reconnecting call meeting', { meetingId });
    await this.#connect(generation, roomId, meetingId);
  }

  // Not `@synchronized`: presence flips at once so the lobby shows without waiting for an in-flight SFU connect.
  async leave(): Promise<void> {
    this.#simulation?.call.leave();
    this.#updateOwn({ joined: false, raisedHand: false });
    this.#endAgentExpectation();
    void this._media.setPresence({ raisedHand: false }).catch((error) => log.catch(error));
    this.#joinGeneration++;
    await this._teardown();
  }

  @synchronized
  private async _teardown(): Promise<void> {
    // The `joined` flag is left alone: it belongs to the optimistic `join()`/`leave()`, and a queued teardown must
    // not flip a superseding join back to the lobby.
    await this.#disconnect();
    const roomId = this._registry.get(this._roomIdAtom);
    roomId && this.left.emit(roomId);
  }

  /** Ends the simulation; its listeners go first, so a closing simulation reports nothing. */
  async #endSimulation(): Promise<void> {
    const simulation = this.#simulation;
    this.#simulation = undefined;
    await simulation?.ctx.dispose();
    await simulation?.call.close();
    if (simulation) {
      // The next simulation numbers its participants from zero again, so a kept choice would silence a stranger.
      const silenced = this._registry.get(this.#silenced);
      this._registry.set(this.#silenced, new Set([...silenced].filter((id) => !isSimulatedId(id))));
    }
  }

  #updateOwn(change: Partial<ManagerState>): void {
    this._registry.update(this.#own, (own) => ({ ...own, ...change }));
  }

  /**
   * Seeds runtime call/media state directly, bypassing the media service; it replaces the live call from then on.
   * The participant list and pulled tracks normally originate from live network peers, which have no
   * source in stories and tests; this seam lets a harness present a deterministic call without a meeting.
   */
  _setState(state: GlobalState): void {
    this._registry.set(this.#seed, state);
  }
}

/** This device's tile, from local state, so it shows as soon as the call is joined. */
const toLocalUser = (own: ManagerState, media: MediaService.MediaState): UserState | undefined =>
  own.deviceKey
    ? {
        id: own.deviceKey,
        name: own.displayName,
        raisedHand: own.raisedHand,
        speaking: media.speaking,
        tracks: {
          audioEnabled: media.audio,
          videoEnabled: media.video,
          screenshareEnabled: media.screenshare,
        },
      }
    : undefined;
