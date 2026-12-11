//
// Copyright 2026 DXOS.org
//

/**
 * A live meeting against the preview EDGE, with the meeting plugin and everything it builds on loaded, and the
 * client's EDGE features set as Composer sets them.
 *
 * The meeting as Composer shows it: its Call tab joins the meeting's own room, and Start transcription is in the call's
 * menu once joined. Each tab boots its own identity, and its call appears once the identity is bound to a
 * `test+*@dxos.org` account, since calls-service serves account holders only. A fresh load makes a new space; its
 * invite link opens the story as a guest that joins that space, so every tab shows the same meeting, its call and
 * its transcript.
 *
 * Needs a network, a microphone and an EDGE serving `/calls/realtimekit/*`. The Audio file story makes the microphone an
 * audio file instead (`audioFile`, else the hosted London recording), played aloud too, so one participant produces
 * speech with nobody speaking. Start transcription in
 * the call's menu spawns the Meeting Participant Process on EDGE (in this tab when EDGE cannot host it); its agent joins
 * the call and each line lands in the meeting's transcript feed, which the Transcript tab shows. Stop transcription
 * ends the process and the agent leaves. `edge` picks the EDGE: preview (the default), dev, which hosts the participant process, or a local stack.
 *
 * The Kai story adds the assistant, so the participant process hands each line that names Kai to the meeting's agent
 * session, which answers in the same transcript. Its audio file asks Kai a question, and the story joins the call,
 * unmutes and starts transcription by itself, so the loop runs with nobody at the keyboard; the trace panel shows the
 * handoff and the session's turn. The Kai (EDGE agent) story runs the process and the session on dev EDGE instead.
 */
import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { TrajectoryStore } from '@dxos/assistant';
import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import { Feed, Filter, Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import { SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import { ClientPlugin, type TestAccountState, initializeIdentity, useTestAccount } from '@dxos/plugin-client/testing';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import { MarkdownPlugin } from '@dxos/plugin-markdown/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import { RoutinePlugin } from '@dxos/plugin-routine/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { EdgeReplicationSetting } from '@dxos/protocols/buf/dxos/echo/metadata_pb';
import { Config } from '@dxos/react-client';
import { useSpaces } from '@dxos/react-client/echo';
import {
  type Invitation,
  Invitation_AuthMethod,
  Invitation_State,
  InvitationEncoder,
} from '@dxos/react-client/invitations';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { Loading, withLayout } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import * as MeetingPlugin from '#meta';
import { Meeting, MeetingOperation } from '#types';

import * as ParticipantControl from '../process/ParticipantControl.ts';
// Google Translate's text-to-speech of the question, padded with silence.
import KAI_AUDIO_URL from './assets/kai-question.m4a?url';
import { SAMPLE_AUDIO_URL, audioFileMicrophone } from './audio-file-microphone.ts';
import { ProcessTracePanel } from './ProcessTracePanel.tsx';

/** The EDGEs the story can run against; a story URL's args cannot carry a URL, so the `edge` arg names one. */
const EDGE_URLS = {
  preview: 'https://preview.dxos.network/',
  dev: 'https://dev.dxos.network/',
  // `pnpm stack start` in dxos/edge.
  local: 'http://localhost:8787/',
} as const;

const edgeUrl = ({ edge }: StoryArgs): string => EDGE_URLS[edge ?? 'preview'];

/** The meeting's own space: an identity's default space is locked to its owner, so it cannot be shared. */
const MEETING_SPACE_NAME = 'Standup';

/** Each tab's identity takes one of these, so its transcript lines carry a speaker name. */
const DISPLAY_NAMES = ['Astrid Holm', 'Bruno Okafor', 'Chiara Rossi', 'Dev Malhotra', 'Elif Kaya', 'Felix Wagner'];

type StoryArgs = {
  /** A `Meeting` invite code: the tab joins the inviter's space instead of using a meeting of its own. */
  invitation?: string;
  /** The Audio file story's microphone, as Storybook's file control gives it; the London recording when none. */
  audioFile?: string | readonly string[];
  /** The EDGE the story runs against; preview by default. */
  edge?: keyof typeof EDGE_URLS;
  /** Loads the assistant, so lines that name Kai reach the meeting's agent session (the Kai story). */
  kai?: boolean;
  /**
   * Where the Kai story's participant process runs: `local` in this tab, `auto` on EDGE when it accepts the process and
   * in this tab otherwise, as Start transcription does.
   */
  processHost?: 'local' | 'auto';
};

/** The URL a story's microphone plays: the picked file, else `fallback` (the London recording by default). */
const microphoneUrl = ({ audioFile }: StoryArgs, fallback = SAMPLE_AUDIO_URL): string =>
  (typeof audioFile === 'string' ? audioFile : audioFile?.[0]) || fallback;

/**
 * Serves the picked audio file as the microphone while the story shows; the real microphone otherwise. Reports whether
 * the file is in place, so the call is not shown, and cannot capture the real microphone, until it is.
 */
const useAudioFileMicrophone = (url: string | undefined): 'ready' | 'pending' | Error => {
  const [state, setState] = useState<'ready' | 'pending' | Error>(url ? 'pending' : 'ready');
  useEffect(() => {
    if (!url) {
      setState('ready');
      return;
    }
    setState('pending');
    let restore: (() => void) | undefined;
    let disposed = false;
    void audioFileMicrophone(url)
      .then((microphone) => {
        if (disposed) {
          microphone.restore();
          return;
        }
        restore = microphone.restore;
        setState('ready');
      })
      .catch((error) => {
        log.catch(error);
        if (!disposed) {
          setState(error instanceof Error ? error : new Error(String(error)));
        }
      });
    return () => {
      disposed = true;
      restore?.();
    };
  }, [url]);
  return state;
};

/**
 * The ready space holding the meeting: the one an invite code names, else the one this tab made. A joined space is
 * listed before it is ready, and reading its database then throws, so only ready spaces are considered.
 */
const useMeetingSpace = (invitation?: string): Space | undefined => {
  const spaces = useSpaces();
  const invitedSpaceId = useMemo(() => {
    const id = invitation && decodeInvitation(invitation)?.spaceId;
    return SpaceId.isValid(id) ? id : undefined;
  }, [invitation]);
  return invitation
    ? spaces.find((space) => space.id === invitedSpaceId)
    : spaces.find((space) => space.properties.name === MEETING_SPACE_NAME);
};

/**
 * Joins the meeting's call and starts transcription once, as a person would from the Call tab and the call's menu, so
 * the Kai story runs with nobody at the keyboard.
 */
const AutoTranscribe = ({
  meeting,
  processHost = 'auto',
}: {
  meeting: Meeting.Meeting;
  processHost?: StoryArgs['processHost'];
}) => {
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const processManager = Hooks.useCapability(Capabilities.ProcessManager);
  const media = Hooks.useCapability(CallsCapabilities.MediaService);
  const [provider] = Hooks.useCapabilities(CallsCapabilities.CallTransportProvider);
  const { invokePromise } = Hooks.useOperationInvoker();
  // Transcription listens to the device's RealtimeKit meeting, which exists only once the session has joined it.
  const { meetingId } = useAtomValue(media.state);
  const started = useRef(false);
  const joinedRoom = useRef<string | undefined>(undefined);
  // As the Call tab names the meeting's room.
  const roomId = Obj.getURI(meeting);
  useEffect(() => {
    // Strict mode runs this twice; a second join would leave the call and rejoin, failing a local participant process.
    if (!provider || joinedRoom.current === roomId) {
      return;
    }
    joinedRoom.current = roomId;
    void provider.join(roomId);
  }, [provider, roomId]);
  useEffect(() => {
    if (meetingId && !started.current) {
      started.current = true;
      // A call is joined muted; the audio file is the microphone, so it speaks only once unmuted.
      void callManager.turnAudioOn();
      if (processHost === 'local') {
        // Preview EDGE may accept the process and run its published code, so a local run starts it here directly.
        void ParticipantControl.start(processManager, { roomId, meeting, meetingId, here: true }).pipe(
          EffectEx.runAndForwardErrors,
        );
      } else {
        void invokePromise(MeetingOperation.SetTranscription, { enabled: true, roomId });
      }
    }
  }, [meetingId, callManager, processManager, invokePromise, meeting, roomId, processHost]);
  return null;
};

/** The meeting with the device's microphone, or with an audio file as the microphone when `microphone` is set. */
const MeetingView = ({
  microphone,
  autoTranscribe,
  ...args
}: StoryArgs & { microphone?: string; autoTranscribe?: boolean }) => {
  const { invitation } = args;
  const microphoneState = useAudioFileMicrophone(microphone);
  const account = useTestAccount(new URL('hub/', edgeUrl(args)).href);
  const space = useMeetingSpace(invitation);
  const [meeting] = useQuery(space?.db, Filter.type(Meeting.Meeting));
  const attendableId = meeting && Obj.getURI(meeting);
  // The article is an attention target, as a plank is in the app, so its toolbars enable when focused.
  const attention = useAttentionAttributes(attendableId);
  if (account !== 'bound' || !space || !meeting || !attendableId || microphoneState !== 'ready') {
    return (
      <Loading
        data={{
          account: describeAccount(account),
          space: !!space,
          meeting: !!meeting,
          microphone: microphoneState instanceof Error ? microphoneState.message : microphoneState,
        }}
      />
    );
  }

  return (
    // Full width, half each: the meeting as Composer shows it, and the space's processes and trace, where EDGE transcribes.
    <div className='grid h-dvh w-dvw grid-cols-2 divide-x divide-separator'>
      <Layout.Flex column grow classNames='min-w-0' {...attention}>
        <Surface.Surface type={AppSurface.Article} data={{ subject: meeting, attendableId }} limit={1} />
      </Layout.Flex>
      <div className='min-w-0'>
        <ProcessTracePanel space={space} />
      </div>
      {autoTranscribe && <AutoTranscribe meeting={meeting} processHost={args.processHost} />}
      {/* Story-only controls float over the article, so the article keeps the layout it has in the app. */}
      <div className='fixed bottom-2 left-2 z-10'>
        <Toolbar.Root classNames='w-fit rounded-sm bg-modal-surface shadow-md'>
          <InviteActions space={space} />
        </Toolbar.Root>
      </div>
    </div>
  );
};

/** The Storybook manager's URL when the story runs inside it; a cross-origin host throws on reading it. */
const storyUrl = (): string => {
  try {
    return (window.top ?? window).location.href;
  } catch {
    return window.location.href;
  }
};

/** This story's URL with `invitation` set; the other args (the EDGE, the audio file) carry over to the guest. */
const inviteUrl = (code: string): string => {
  const url = new URL(storyUrl());
  const args = (url.searchParams.get('args') ?? '').split(';').filter((arg) => arg && !arg.startsWith('invitation:'));
  url.searchParams.set('args', [...args, `invitation:${code}`].join(';'));
  return url.href;
};

/**
 * A standing multi-use invitation to the meeting's space, with no auth step, so anyone opening the link joins.
 * Composer invites through the space's members dialog, which this story does not load.
 */
const InviteActions = ({ space }: { space: Space }) => {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const invitation = space.share({ multiUse: true, authMethod: Invitation_AuthMethod.NONE });
    const subscription = invitation.subscribe((state) => {
      if (state.state === Invitation_State.CONNECTING) {
        setUrl(inviteUrl(InvitationEncoder.encode(state)));
      }
    });
    return () => {
      subscription.unsubscribe();
      void invitation.cancel();
    };
  }, [space]);

  const handleCopy = useCallback(() => url && void navigator.clipboard.writeText(url), [url]);
  const handleOpen = useCallback(() => url && window.open(url, '_blank'), [url]);

  return (
    <>
      <Button.Root icon='ph--link--regular' label='Copy invite link' iconOnly disabled={!url} onClick={handleCopy} />
      <Button.Root icon='ph--user-plus--regular' label='Open as guest' iconOnly disabled={!url} onClick={handleOpen} />
    </>
  );
};

class JoinSpaceError extends BaseError.extend('JoinSpaceError', 'Could not join the invited space.') {}

/** The invitation a code encodes, or nothing for a malformed code, so a typo in the arg leaves the story loading. */
const decodeInvitation = (code: string): Invitation | undefined => {
  try {
    return InvitationEncoder.decode(code);
  } catch (error) {
    log.catch(error);
    return undefined;
  }
};

/** What the Loading state shows for the account: pending, bound, or why binding failed. */
const describeAccount = (account: TestAccountState): string => (account instanceof Error ? account.message : account);

/** Joins the invitation's space, resolving once the guest is admitted. */
const joinSpace = (client: Client, invitation: Invitation) =>
  Effect.callback<void, JoinSpaceError>((resume) => {
    const observable = client.spaces.join(invitation);
    const subscription = observable.subscribe(
      (state) => {
        if (state.state === Invitation_State.SUCCESS) {
          resume(Effect.void);
        }
      },
      (error) => resume(Effect.fail(new JoinSpaceError({ cause: error }))),
    );
    return Effect.sync(() => subscription.unsubscribe());
  });

const meta = {
  title: 'plugins/plugin-meeting/stories/Meeting',
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(({ args }) => ({
      // The trace panel's labels; Composer gets them from the assistant plugin, which the story does not load.
      capabilities: [Capability.contribute(AppCapabilities.Translations, traceTranslations)],
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            Feed.Feed,
            Transcript.Transcript,
            Meeting.Meeting,
            Text.Text,
            Trace.Message,
            // The meeting's agent session, which the participant process makes on the first line that names Kai.
            Agent.Session,
            Skill.Skill,
            ...TrajectoryStore.types,
          ],
          // As Composer sets them: an invited tab receives the space's objects and the transcript feed through the
          // replicators.
          config: new Config({
            runtime: {
              client: { edgeFeatures: { signaling: true, subductionReplicator: true, feedReplicator: true } },
              services: { edge: { url: edgeUrl(args) } },
            },
          }),
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client, {
                displayName: DISPLAY_NAMES[Math.floor(Math.random() * DISPLAY_NAMES.length)],
              });
              if (args.invitation) {
                // The inviter's space already holds the meeting; a failed join leaves the story loading, with the cause logged.
                const invitation = decodeInvitation(args.invitation);
                if (invitation) {
                  yield* joinSpace(client, invitation).pipe(
                    Effect.catch((error) => Effect.sync(() => log.catch(error))),
                  );
                }
                return;
              }

              const space = yield* Effect.promise(() => client.spaces.create({ name: MEETING_SPACE_NAME }));
              yield* Effect.promise(() => space.waitUntilReady());
              yield* Effect.promise(() => space.internal.setEdgeReplicationPreference(EdgeReplicationSetting.ENABLED));

              const transcriptFeed = space.db.add(Feed.make());
              space.db.add(
                Obj.make(Meeting.Meeting, {
                  name: 'Standup',
                  participants: [],
                  transcript: Ref.make(space.db.add(Transcript.make(Ref.make(transcriptFeed)))),
                  notes: Ref.make(space.db.add(Text.make({ content: '' }))),
                  summary: Ref.make(space.db.add(Text.make({ content: '' }))),
                }),
              );
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
        StorybookPlugin.make({}),
        InboxPlugin.make(),
        CallsPlugin.make(),
        TranscriptionPlugin.make(),
        MeetingPlugin.make(),
        MarkdownPlugin.make(),
        PreviewPlugin.make(),
        RoutinePlugin.make(),
        // Serves `Agent.Service` and the model, through EDGE's AI service, to the participant process in this tab.
        ...(args.kai ? [AssistantPlugin.make()] : []),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
  },
  // Live: each render binds a Hub account and makes a replicated space, which CI's smoke run must not do.
  tags: ['!test'],
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<StoryArgs>;

const argTypes = {
  invitation: { control: 'text' },
  edge: { control: 'inline-radio', options: Object.keys(EDGE_URLS) },
} as const;

/** The meeting with the device's microphone. */
export const Default: Story = {
  name: 'Meeting',
  render: (args) => <MeetingView {...args} />,
  argTypes,
};

/** The same meeting with an audio file as the microphone, played aloud too, so a call has speech without a speaker. */
export const AudioFile: Story = {
  name: 'Audio file',
  render: (args) => <MeetingView {...args} microphone={microphoneUrl(args)} />,
  argTypes: { ...argTypes, audioFile: { control: { type: 'file', accept: 'audio/*' } } },
};

const kaiArgTypes: Story['argTypes'] = {
  ...argTypes,
  audioFile: { control: { type: 'file', accept: 'audio/*' } },
  processHost: { control: 'inline-radio', options: ['local', 'auto'] },
};

/**
 * Kai in the meeting: the audio file asks "Kai, what are the three primary colors?" after 6 s of silence, the
 * participant process hands that line to the meeting's agent session, and Kai's answer lands in the same transcript. The
 * story joins the call, unmutes and starts transcription by itself. The participant process and Kai's session both run
 * in this tab.
 */
export const Kai: Story = {
  name: 'Kai',
  render: (args) => <MeetingView {...args} microphone={microphoneUrl(args, KAI_AUDIO_URL)} autoTranscribe />,
  args: { kai: true, processHost: 'local' },
  argTypes: kaiArgTypes,
};

/**
 * Kai with an EDGE agent: as the Kai story, but the participant process and Kai's session run on dev EDGE, which serves
 * the process `Agent.Service` and runs plugin-meeting's published bundle; this tab only joins the call and plays the
 * question. The trace panel shows no events for EDGE processes yet.
 */
export const KaiEdge: Story = {
  name: 'Kai (EDGE agent)',
  render: Kai.render,
  args: { kai: true, edge: 'dev', processHost: 'auto' },
  argTypes: kaiArgTypes,
};
