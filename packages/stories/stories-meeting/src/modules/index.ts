//
// Copyright 2026 DXOS.org
//

import * as Role from '@dxos/app-framework/Role';
import * as Surface from '@dxos/app-framework/Surface';

import { CalendarModule } from './CalendarModule.tsx';
import { EventModule } from './EventModule.tsx';
import { MeetingCompanionModule, MeetingModule } from './MeetingModule.tsx';

export * from './useMeetingFlow.ts';

/** Roles of the story's cells, so a layout names a cell by its token. */
export const StoryRole = {
  Calendar: Role.make<Record<string, unknown>>('org.dxos.stories.meeting.role.calendar'),
  Event: Role.make<Record<string, unknown>>('org.dxos.stories.meeting.role.event'),
  Meeting: Role.make<Record<string, unknown>>('org.dxos.stories.meeting.role.meeting'),
  MeetingCompanion: Role.make<Record<string, unknown>>('org.dxos.stories.meeting.role.meetingCompanion'),
};

/** The cells as surfaces, contributed by the story's modules plugin. */
export const moduleSurfaces: Surface.Definition[] = [
  Surface.create({ id: 'meeting.calendar', filter: Surface.makeFilter(StoryRole.Calendar), component: CalendarModule }),
  Surface.create({ id: 'meeting.event', filter: Surface.makeFilter(StoryRole.Event), component: EventModule }),
  Surface.create({ id: 'meeting.meeting', filter: Surface.makeFilter(StoryRole.Meeting), component: MeetingModule }),
  Surface.create({
    id: 'meeting.meetingCompanion',
    filter: Surface.makeFilter(StoryRole.MeetingCompanion),
    component: MeetingCompanionModule,
  }),
];
