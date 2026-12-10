//
// Copyright 2026 DXOS.org
//

import React, { useEffect } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Space } from '@dxos/react-client/echo';
import { AttendableContainer } from '@dxos/react-ui-attention';

import { Placeholder } from './Placeholder.tsx';
import { useMeetingFlow } from './useMeetingFlow.ts';

/** The event selected in the calendar, whose toolbar carries plugin-meeting's "Create meeting". */
export const EventModule = () => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <EventModuleContainer space={space} /> : null;
};

const EventModuleContainer = ({ space }: { space: Space }) => {
  const { calendar, event, eventPath } = useMeetingFlow(space);
  const { graph } = ToolkitHooks.useAppGraph();

  // In Composer the nav tree's traversal makes the event's node; without it the node is missing and the event
  // toolbar finds no actions contributed to it.
  useEffect(() => {
    if (eventPath) {
      AppGraph.expandPath(graph, eventPath);
    }
  }, [graph, eventPath]);

  if (!calendar || !event || !eventPath) {
    return <Placeholder title='Event' message='Select an event in the calendar.' testId='meeting.event' />;
  }

  return (
    <AttendableContainer id={eventPath} classNames='contents'>
      <Surface.Surface
        type={AppSurface.Article}
        data={{ subject: event, companionTo: calendar, attendableId: eventPath, nodeId: eventPath }}
        limit={1}
      />
    </AttendableContainer>
  );
};
