//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Space } from '@dxos/react-client/echo';
import { AttendableContainer } from '@dxos/react-ui-attention';

import { Placeholder } from './Placeholder.tsx';
import { useMeetingFlow } from './useMeetingFlow.ts';

type ModuleProps = { data?: { attendableId?: string } };

/**
 * The primary plank: the selected event's meeting, whose Call tab holds the call. While joined it stays on the call's
 * meeting, so selecting another event doesn't unmount the call's controls.
 */
export const MeetingModule = () => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <MeetingModuleContainer space={space} /> : null;
};

const MeetingModuleContainer = ({ space }: { space: Space }) => {
  const { event, meeting: selectedMeeting, callMeeting } = useMeetingFlow(space);
  const meeting = callMeeting ?? selectedMeeting;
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
  const { callMeeting } = useMeetingFlow(space);
  if (!callMeeting) {
    return (
      <Placeholder
        title='Meeting companion'
        message="Join the meeting's call to open the meeting beside it."
        testId='meeting.companion'
      />
    );
  }

  return <Surface.Surface type={AppSurface.Article} data={{ subject: callMeeting, attendableId }} limit={1} />;
};
