//
// Copyright 2026 DXOS.org
//

import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { Filter, Query } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import { type Space, useQuery } from '@dxos/react-client/echo';
import { useSelection } from '@dxos/react-ui-attention';
import { Event } from '@dxos/types';

export type MeetingFlow = {
  calendar?: Calendar.Calendar;
  /** The calendar's graph path: the context its article publishes the event selection under. */
  calendarPath?: string;
  /** The event selected in the calendar. */
  event?: Event.Event;
  /** The selected event's graph node, a child of the calendar's; meeting actions hang off it. */
  eventPath?: string;
  /** The meeting made for the selected event. */
  meeting?: Meeting.Meeting;
};

/** What every cell reads: the calendar, the event selected in it, and that event's meeting. */
export const useMeetingFlow = (space: Space): MeetingFlow => {
  const [calendar] = useQuery(space.db, Filter.type(Calendar.Calendar));
  const feed = useResolveRef(calendar?.feed);
  const events = useQuery(
    space.db,
    feed ? Query.select(Filter.type(Event.Event)).from(feed) : Query.select(Filter.nothing()),
  );
  const meetings = useQuery(space.db, Filter.type(Meeting.Meeting));

  const calendarPath = calendar ? GraphPath.getObjectPathFromObject(calendar) : undefined;
  const selectedId = useSelection(calendarPath, 'single');
  const event = events.find((candidate) => candidate.id === selectedId);
  const eventPath = calendarPath && event ? `${calendarPath}/${event.id}` : undefined;
  const meeting = event ? Meeting.findMeetingForEvent(meetings, event) : undefined;

  return { calendar, calendarPath, event, eventPath, meeting };
};
