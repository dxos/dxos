//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Space } from '@dxos/react-client/echo';
import { AttendableContainer } from '@dxos/react-ui-attention';

import { useMeetingFlow } from './useMeetingFlow.ts';

/** The calendar's own article; selecting an event in it drives the other cells. */
export const CalendarModule = () => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <CalendarModuleContainer space={space} /> : null;
};

const CalendarModuleContainer = ({ space }: { space: Space }) => {
  const { calendar, calendarPath } = useMeetingFlow(space);
  if (!calendar || !calendarPath) {
    return null;
  }

  // The article publishes its selection under its attendable id, and the event and meeting cells read it there,
  // so the cell attends the calendar's path rather than its positional id.
  return (
    <AttendableContainer id={calendarPath} classNames='contents'>
      <Surface.Surface type={AppSurface.Article} data={{ subject: calendar, attendableId: calendarPath }} limit={1} />
    </AttendableContainer>
  );
};
