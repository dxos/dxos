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
 * Needs a network, a microphone and an EDGE serving `/calls/realtimekit/*`. With `audioFile` or `sampleAudio` set, the
 * microphone is an audio file instead, so one participant produces speech with nobody speaking. Run participant
 * process spawns the Meeting Participant Process for the joined call, in this tab or on EDGE as `processHost` says; it
 * listens through `CallsService` and writes each line to the meeting's transcript feed, which the Transcript tab shows.
 */
import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Feed, Filter, Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { BaseError } from '@dxos/errors';
import { SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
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
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { Loading, withLayout } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import * as MeetingPlugin from '#meta';
import { Meeting } from '#types';

import * as MeetingParticipantProcess from '../process/MeetingParticipantProcess.ts';
import { SAMPLE_AUDIO_URL, audioFileMicrophone } from './audio-file-microphone.ts';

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
  /** An audio file the microphone plays instead of the device, as Storybook's file control gives it. */
  audioFile?: string | readonly string[];
  /** Use the bundled stand-up recording as the microphone, when no `audioFile` is picked. */
  sampleAudio?: boolean;
  /** Where Run participant process spawns the process: this tab's process host, or EDGE in the meeting's space. */
  processHost?: 'local' | 'edge';
  /** The EDGE the story runs against; preview by default. */
  edge?: keyof typeof EDGE_URLS;
};

/** The URL the microphone plays, if the story mocks it. */
const microphoneUrl = ({ audioFile, sampleAudio }: StoryArgs): string | undefined => {
  const picked = typeof audioFile === 'string' ? audioFile : audioFile?.[0];
  return picked || (sampleAudio ? SAMPLE_AUDIO_URL : undefined);
};

/** Serves the picked audio file as the microphone while the story shows; the real microphone otherwise. */
const useAudioFileMicrophone = (url: string | undefined) => {
  useEffect(() => {
    if (!url) {
      return;
    }
    let restore: (() => void) | undefined;
    let disposed = false;
    void audioFileMicrophone(url)
      .then((microphone) => (disposed ? microphone.restore() : (restore = microphone.restore)))
      .catch((error) => log.catch(error));
    return () => {
      disposed = true;
      restore?.();
    };
  }, [url]);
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

const MeetingView = (args: StoryArgs) => {
  const { invitation } = args;
  useAudioFileMicrophone(microphoneUrl(args));
  const account = useTestAccount(new URL('hub/', edgeUrl(args)).href);
  const space = useMeetingSpace(invitation);
  const [meeting] = useQuery(space?.db, Filter.type(Meeting.Meeting));
  const attendableId = meeting && Obj.getURI(meeting);
  // The article is an attention target, as a plank is in the app, so its toolbars enable when focused.
  const attention = useAttentionAttributes(attendableId);
  if (account !== 'bound' || !space || !meeting || !attendableId) {
    return <Loading data={{ account: describeAccount(account), space: !!space, meeting: !!meeting }} />;
  }

  return (
    <Layout.Flex column grow>
      <Layout.Flex column grow {...attention}>
        <Surface.Surface type={AppSurface.Article} data={{ subject: meeting, attendableId }} limit={1} />
      </Layout.Flex>
      {/* Story-only controls float over the article, so the article keeps the layout it has in the app. */}
      <Toolbar.Root classNames='fixed top-2 left-2 z-10 w-fit rounded-sm bg-modal-surface shadow-md'>
        <InviteActions space={space} />
        <ParticipantProcessAction space={space} meeting={meeting} host={args.processHost ?? 'local'} />
      </Toolbar.Root>
    </Layout.Flex>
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

type ParticipantProcessActionProps = { space: Space; meeting: Meeting.Meeting; host: 'local' | 'edge' };

/**
 * Spawns the Meeting Participant Process for the call this tab has joined, through the app's process manager: in this
 * tab, where it listens through the local `CallsService`, or on EDGE, where compute-service hosts it. It writes the
 * meeting's transcript feed. A second click stops it; a refused spawn shows its reason in the button's label.
 */
const ParticipantProcessAction = ({ space, meeting, host }: ParticipantProcessActionProps) => {
  const runtime = Hooks.useProcessManagerRuntime();
  const media = Hooks.useCapability(CallsCapabilities.MediaService);
  const { meetingId, connection } = useAtomValue(media.state);
  const [process, setProcess] = useState<Process.Process<MeetingParticipantProcess.Input>>();
  const [failure, setFailure] = useState<string>();

  const handleClick = useCallback(() => {
    if (process) {
      void runtime.runPromise(process.submitInput({ _tag: 'stop' })).catch((error) => log.catch(error));
      setProcess(undefined);
      return;
    }
    if (!meetingId) {
      return;
    }
    setFailure(undefined);
    void runtime
      .runPromise(
        Effect.gen(function* () {
          const manager = yield* Process.ManagerService;
          const handle = yield* manager.spawn(MeetingParticipantProcess.make(), {
            name: 'Meeting participant',
            target: Obj.getURI(meeting),
            environment: { space: space.id },
            location: host === 'edge' ? { kind: 'edge', space: space.id } : { kind: 'local' },
          });
          yield* handle.submitInput({ _tag: 'listen', meetingId });
          return handle;
        }).pipe(Effect.provide(ServiceBroker.provide({ space: space.id }, Process.ManagerService))),
      )
      .then(setProcess)
      .catch((error) => {
        log.catch(error);
        setFailure(error instanceof Error ? error.message : String(error));
      });
  }, [runtime, process, meetingId, meeting, space, host]);

  return (
    <Button.Root
      icon={process ? 'ph--stop--regular' : failure ? 'ph--warning--regular' : 'ph--waveform--regular'}
      label={
        process
          ? `Stop participant process (${host})`
          : failure
            ? `Participant process failed to start on ${host}: ${failure}`
            : `Run participant process (${host})`
      }
      iconOnly
      disabled={!process && (connection !== 'joined' || !meetingId)}
      onClick={handleClick}
    />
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
    withLayout({ layout: 'column' }),
    withPluginManager<StoryArgs>(({ args }) => ({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [Feed.Feed, Transcript.Transcript, Meeting.Meeting, Text.Text],
          // As Composer sets them: the call's swarm needs EDGE signaling, and an invited tab receives the space's
          // objects and the transcript feed through the replicators.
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
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
  },
  // Live: each render binds a preview Hub account and makes a replicated space, which CI's smoke run must not do.
  tags: ['!test'],
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<StoryArgs>;

export const Default: Story = {
  name: 'Meeting',
  render: (args) => <MeetingView {...args} />,
  argTypes: {
    invitation: { control: 'text' },
    audioFile: { control: { type: 'file', accept: 'audio/*' } },
    sampleAudio: { control: 'boolean' },
    processHost: { control: 'inline-radio', options: ['local', 'edge'] },
    edge: { control: 'inline-radio', options: Object.keys(EDGE_URLS) },
  },
};
