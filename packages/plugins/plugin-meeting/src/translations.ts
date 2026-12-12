//
// Copyright 2023 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { Meeting } from '#types';

import { MeetingNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Meeting.Meeting)]: {
        'typename.label': 'Meeting',
        'typename.label_zero': 'Meetings',
        'typename.label_one': 'Meeting',
        'typename.label_other': 'Meetings',
        'object-name.placeholder': 'New meeting',
        'add-object.label': 'Add meeting',
        'rename-object.label': 'Rename meeting',
        'delete-object.label': 'Delete meeting',
        'object-deleted.label': 'Meeting deleted',
      },
      [MeetingNamespace.key]: {
        'plugin.name': 'Meeting',
        'meetings.label': 'All Meetings',
        'meeting.label': 'Meeting',

        'start-transcription.label': 'Start transcription',
        'stop-transcription.label': 'Stop transcription',

        'meeting-list.label': 'Meetings',
        'create-meeting.label': 'Start New Meeting',
        'create-meeting-for-event.label': 'Create meeting',
        'open-meeting-for-event.label': 'Open meeting',
        'select-meeting.label': 'Set Active',
        'share-call-link.label': 'Share call link',

        'meeting-toolbar.menu': 'Meeting',
        'meeting-tabs.menu': 'View',
        'meeting-companion.label': 'Meeting Notes',
        'notes.label': 'Notes',
        'transcript.label': 'Transcript',
        'stats.label': 'Stats',
        'summary.label': 'Summary',
        'call.label': 'Call',
        'regenerate-summary.label': 'Regenerate Summary',
        'generate-summary.label': 'Generate Summary',

        'transcript-companion.label': 'Meeting Transcript',

        'open-meeting.label': 'Open meeting',
        'agent-listening.label': 'Listening',
        'agent-working.label': 'Working',
      },
    },
  },
] as const satisfies Theme.Resource[];
