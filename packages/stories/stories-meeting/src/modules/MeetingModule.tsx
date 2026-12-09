//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import type * as Meeting from '@dxos/plugin-meeting/Meeting';
import { type Space } from '@dxos/react-client/echo';
import { AttendableContainer } from '@dxos/react-ui-attention';

import { Placeholder } from './Placeholder.tsx';
import { useMeetingFlow } from './useMeetingFlow.ts';

type ModuleProps = { data?: { attendableId?: string } };

/** The primary plank: the selected event's meeting, whose Call tab holds the call. */
export const MeetingModule = () => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <MeetingModuleContainer space={space} /> : null;
};

const MeetingModuleContainer = ({ space }: { space: Space }) => {
  const { event, meeting } = useMeetingFlow(space);
  if (!meeting) {
    return (
      <Placeholder
        title='Meeting'
        message={event ? 'Create a meeting from the event toolbar.' : 'Select an event in the calendar.'}
        testId='meeting.primary'
      />
    );
  }

  const meetingPath = GraphPath.getObjectPathFromObject(meeting);
  return (
    <AttendableContainer id={meetingPath} classNames='contents'>
      <Surface.Surface type={AppSurface.Article} data={{ subject: meeting, attendableId: meetingPath }} limit={1} />
    </AttendableContainer>
  );
};

/**
 * The meeting beside its call, as plugin-meeting's `meetingCallCompanion` puts it in Composer: only while joined
 * to the meeting's own room. Its Transcript tab is the transcript.
 */
export const MeetingCompanionModule = ({ data }: ModuleProps) => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <MeetingCompanionModuleContainer space={space} attendableId={data?.attendableId} /> : null;
};

const MeetingCompanionModuleContainer = ({ space, attendableId }: { space: Space; attendableId?: string }) => {
  const { meeting } = useMeetingFlow(space);
  const inCall = useInMeetingCall(meeting);
  if (!meeting || !inCall) {
    return (
      <Placeholder
        title='Meeting companion'
        message="Join the meeting's call to open the meeting beside it."
        testId='meeting.companion'
      />
    );
  }

  return <Surface.Surface type={AppSurface.Article} data={{ subject: meeting, attendableId }} limit={1} />;
};

/** Whether this client is joined to the meeting's call, whose room is the meeting's URI. */
const useInMeetingCall = (meeting?: Meeting.Meeting): boolean => {
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const joined = useAtomValue(callManager.joinedAtom);
  const roomId = useAtomValue(callManager.roomIdAtom);
  return !!meeting && joined && roomId === Obj.getURI(meeting);
};
