//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Database, Ref, Type } from '@dxos/echo';
import { DXN } from '@dxos/keys';
import { Channel, Event } from '@dxos/types';

import * as Meeting from './Meeting.ts';

export const Create = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.create'),
    name: 'Create Meeting',
    icon: 'ph--video-camera--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    name: Schema.optional(Schema.String),
    channel: Schema.optional(Type.getSchema(Channel.Channel)),
    /** Anchor the new meeting to this event (creates a `Meeting --AnchoredTo--> Event` relation). */
    event: Schema.optional(Ref.Ref(Event.Event)),
    /** Create the meeting in this database with no anchor (e.g. a meeting recorded from another app). */
    db: Schema.optional(Database.Database),
  }),
  output: Schema.Struct({
    object: Type.getSchema(Meeting.Meeting),
  }),
});

export const SetActive = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.setActive'),
    name: 'Set Active Meeting',
    icon: 'ph--video-camera--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    object: Schema.optional(Type.getSchema(Meeting.Meeting)),
  }),
  output: Schema.Struct({
    object: Schema.optional(Type.getSchema(Meeting.Meeting)),
  }),
});

export const HandlePayload = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.handlePayload'),
    name: 'Handle Meeting Payload',
    icon: 'ph--arrows-clockwise--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    // The call activity's `MeetingPayload.meeting_id`: the meeting's URI.
    meetingId: Schema.optional(Schema.String),
  }),
  output: Schema.Void,
});

export const SetTranscription = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.setTranscription'),
    name: 'Set Meeting Transcription',
    icon: 'ph--subtitles--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    enabled: Schema.Boolean,
    /**
     * The call's room id (its anchor's URI). When starting, the transcript needs an active meeting: a meeting's own
     * room activates that meeting, and a channel's room activates a new one if none is active.
     */
    roomId: Schema.optional(Schema.String),
  }),
  output: Schema.Void,
});

export const Summarize = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.summarize'),
    name: 'Summarize Meeting',
    icon: 'ph--text-align-left--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    meeting: Type.getSchema(Meeting.Meeting),
  }),
  output: Schema.Void,
}).pipe(Operation.visible);
