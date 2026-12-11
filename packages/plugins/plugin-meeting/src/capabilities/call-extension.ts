//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { type SoundEffect, createSoundEffect } from '@dxos/react-ui-audio/sound';

import { Meeting, MeetingActivity, MeetingCapabilities, MeetingOperation } from '#types';

import { MeetingNamespace } from '../namespace.ts';
import { resolveUri } from '../operations/resolve-uri.ts';
import * as Addressing from '../process/Addressing.ts';
import {
  AgentActivity,
  AgentStatus,
  AgentStatusTracker,
  AgentWatcher,
  TranscriptSink,
  type TranscriptTarget,
} from '../transcript/index.ts';

/** Long enough to read a reply of a few sentences while looking at something else. */
const REPLY_TOAST_DURATION = 12_000;

/**
 * Connects the call to the meeting it is for: follows the call's meeting activity, writes a simulated call's scripted
 * lines into that meeting's feed, and announces what the agent does: a cue when it starts on a turn, a toast and a cue
 * when it replies, and Listening or Working on its tile meanwhile. A live call's transcript is written by its Meeting
 * Participant Process.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Get context for lazy capability access in callbacks.
    const capabilities = yield* Capability.Service;
    const store = yield* MeetingCapabilities.State;
    const callManager = yield* Capability.get(CallsCapabilities.Manager);
    const registry = yield* Capability.get(Capabilities.AtomRegistry);

    /** The active meeting's transcript feed, resolved per segment so a meeting selected mid-call is written to. */
    const resolveTarget = async (): Promise<TranscriptTarget | undefined> => {
      const meeting = store.state.activeMeeting;
      const db = meeting && Obj.getDatabase(meeting);
      if (!meeting || !db) {
        return undefined;
      }
      const transcript = await meeting.transcript.load();
      return { db, feed: await transcript.feed.load() };
    };

    // A simulated call's scripted lines are written as spoken; a live call's are written by its participant process.
    const simulatedSink = new TranscriptSink({ resolveTarget });

    const cues = {
      AgentWorking: createSoundEffect('AgentWorking'),
      AgentAnswered: createSoundEffect('AgentAnswered'),
    } satisfies Partial<Record<SoundEffect, unknown>>;
    /** Plays a cue to a user who is listening to the call; with the meeting merely open it would be noise. */
    const playCue = (effect: keyof typeof cues) => {
      if (!registry.get(callManager.joinedAtom)) {
        return;
      }
      log.info('agent cue', { effect });
      // The browser refuses sound before the user has interacted with the page.
      cues[effect].play().catch((error) => log.warn('agent cue not played', { effect, error }));
    };

    const agentStatusAtom = Atom.make<AgentStatus.Status>('listening');
    const agentStatus = new AgentStatusTracker({ onChange: (status) => registry.set(agentStatusAtom, status) });
    const noStatus = Atom.make<CallsCapabilities.ParticipantStatusValue | undefined>(undefined);
    /** The agent's tile says what it is doing; every other participant's says nothing. */
    const participantStatus = Atom.family((participantId: string) =>
      CallsService.isAgentParticipant(participantId)
        ? Atom.make((get): CallsCapabilities.ParticipantStatusValue => {
            const status = get(agentStatusAtom);
            return {
              id: status,
              label: [
                status === 'working' ? 'agent-working.label' : 'agent-listening.label',
                { ns: MeetingNamespace.key },
              ],
              active: status === 'working',
            };
          })
        : noStatus,
    );

    // Read from ECHO rather than raised where it happens: the agent's session and `Reply` may run on EDGE.
    const agent = new AgentWatcher({
      onWorking: (meeting, prompt) => {
        if (isCallMeeting(meeting)) {
          agentStatus.handOff(prompt);
          playCue('AgentWorking');
        }
      },
      onReply: (meeting, message) => {
        if (isCallMeeting(meeting)) {
          agentStatus.reply(message);
          playCue('AgentAnswered');
        }
        const { invokePromise } = capabilities.get(Capabilities.OperationInvoker);
        const open: LayoutOperation.Toast['actionLabel'] = ['open-meeting.label', { ns: MeetingNamespace.key }];
        void invokePromise(LayoutOperation.AddToast, {
          // Keyed by the line, so a reply announced again replaces its toast.
          id: `${MeetingNamespace.key}/reply/${message.id}`,
          icon: 'ph--chat-circle-text--regular',
          title: message.sender.name ?? Addressing.AGENT_NAME,
          description: AgentActivity.summarize(AgentActivity.text(message)),
          duration: REPLY_TOAST_DURATION,
          actionLabel: open,
          actionAlt: open,
          onAction: () =>
            void invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(meeting)] }).then(
              ({ error }) => error && log.warn('failed to open the meeting from a reply toast', { error }),
            ),
        }).then(({ error }) => error && log.warn('failed to show a reply toast', { error }));
      },
    });

    /** The joined call's own meeting: its room names it, whether or not this device started the transcript. */
    let roomMeeting: Meeting.Meeting | undefined;
    /** The room last looked up, so a late answer for a room the call has left is dropped. */
    let watchedRoomId: string | undefined;
    /**
     * Whether `meeting` is the one this device's call is for: the room's own, else the one the call shares as its
     * activity. The tile and the cues are the call's; a meeting that is only watched raises its toast and nothing else.
     */
    const callMeetingId = () =>
      AgentStatus.callMeeting(registry.get(callManager.joinedAtom), roomMeeting, store.state.activeMeeting)?.id;
    const isCallMeeting = (meeting: Meeting.Meeting) => meeting.id === callMeetingId();
    /** The call's meeting the tracker's turns belong to. */
    let trackedMeetingId: string | undefined;
    /** Set when this module ends: the room lookup is not in its scope, and may answer after the watcher is disposed. */
    let ended = false;
    const watchMeetings = () => {
      if (ended) {
        return;
      }
      const meetingId = callMeetingId();
      if (meetingId !== trackedMeetingId) {
        // A turn of the meeting the call was for is not this one's, and its reply is no longer watched for.
        trackedMeetingId = meetingId;
        agentStatus.reset();
      }
      agent.setMeetings([roomMeeting, store.state.activeMeeting].filter((meeting) => meeting !== undefined));
    };
    const watchRoom = () => {
      const roomId = registry.get(callManager.joinedAtom) ? registry.get(callManager.roomIdAtom) : undefined;
      if (roomId === watchedRoomId) {
        return;
      }
      watchedRoomId = roomId;
      roomMeeting = undefined;
      // The next call starts with the agent listening, whatever it was doing when this one was left.
      agentStatus.reset();
      watchMeetings();
      if (roomId === undefined) {
        return;
      }
      void EffectEx.runAndForwardErrors(
        resolveUri(roomId).pipe(Effect.provideService(Capability.Service, capabilities)),
      )
        .then((anchor) => {
          if (watchedRoomId === roomId && Obj.instanceOf(Meeting.Meeting, anchor)) {
            roomMeeting = anchor;
            watchMeetings();
          }
        })
        .catch((error) => log.catch(error));
    };

    /** The meeting id last resolved from the call, so a rewrite of the same activity does not resolve it again. */
    let handledMeetingId: string | undefined;
    const unsubscribe = [
      () => {
        ended = true;
        agent.dispose();
      },
      // Clears the timer of a turn in progress.
      () => agentStatus.reset(),
      // Held for this module's life, so a status set while no tile reads it is kept.
      registry.mount(agentStatusAtom),
      registry.subscribe(callManager.joinedAtom, watchRoom, { immediate: true }),
      registry.subscribe(callManager.roomIdAtom, watchRoom),
      registry.subscribe(store.stateAtom, watchMeetings),
      callManager.simulatedUtterance.on(({ speaker, text }) => {
        const started = new Date().toISOString();
        void simulatedSink
          .write({ _tag: 'transcript', started, text }, { name: speaker })
          .catch((error) => log.catch(error));
      }),
      callManager.left.on(() => {
        handledMeetingId = undefined;
        store.updateState(() => ({}));
      }),
      // Immediate, so a meeting the call already shares when this module activates is resolved too.
      registry.subscribe(
        callManager.activityAtom(MeetingActivity.meetingKey()),
        (payload) => {
          const meetingId = MeetingActivity.getMeetingId(payload);
          if (meetingId === undefined || meetingId === handledMeetingId) {
            return;
          }
          handledMeetingId = meetingId;
          const { invokePromise } = capabilities.get(Capabilities.OperationInvoker);
          void invokePromise(MeetingOperation.HandlePayload, { meetingId }).catch((error) => log.catch(error));
        },
        { immediate: true },
      ),
    ];
    // The manager outlives this module, so a reactivation would otherwise write every segment twice.
    yield* Effect.addFinalizer(() => Effect.sync(() => unsubscribe.forEach((dispose) => dispose())));
    return Capability.contribute(CallsCapabilities.ParticipantStatus, { status: participantStatus });
  }),
);
