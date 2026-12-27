//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import { Database, Ref, Type } from '@dxos/echo';
import { DXN, EntityId } from '@dxos/keys';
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
    // The call activity's `MeetingPayload.meetingId`: the meeting's URI.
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

/**
 * Makes the meeting's entity extraction routine when it has none and the transcription settings allow entity
 * extraction: a routine that annotates each new line of the meeting's transcript, which op:SetTranscription asks for
 * when it turns transcription on.
 */
export const EnsureExtraction = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.ensureExtraction'),
    name: 'Ensure Meeting Entity Extraction',
    icon: 'ph--tag--regular',
  },
  services: [Capability.Service, Database.Service],
  input: Schema.Struct({
    meeting: Ref.Ref(Meeting.Meeting),
  }),
  output: Schema.Struct({
    /** The meeting's routine; none when entity extraction is turned off. */
    routine: Schema.optional(Ref.Ref(Routine.Routine)),
    /** Whether this call made the routine. */
    created: Schema.Boolean,
  }),
});

/**
 * Makes the routine that keeps the meeting's summary up to date with its transcript when it has none and the
 * `liveSummary` setting is on, which op:SetTranscription asks for when it turns transcription on.
 */
export const EnsureSummary = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.ensureSummary'),
    name: 'Ensure Meeting Live Summary',
    icon: 'ph--tree-structure--regular',
  },
  services: [Capability.Service, Database.Service],
  input: Schema.Struct({
    meeting: Ref.Ref(Meeting.Meeting),
  }),
  output: Schema.Struct({
    /** The meeting's routine; none when the live summary is off. */
    routine: Schema.optional(Ref.Ref(Routine.Routine)),
    /** Whether this call made the routine. */
    created: Schema.Boolean,
  }),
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

/**
 * The meeting agent's reply: a line in the meeting's transcript feed, attributed to the agent, which every participant
 * reads in the Transcript tab. The participant process never reads it back, so it cannot address the agent again.
 */
export const Reply = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.meeting.sendReply'),
    name: 'Reply in meeting',
    description: "Adds the agent's reply to the meeting's transcript, where everyone in the call reads it.",
    icon: 'ph--chat-circle-text--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    meeting: Ref.Ref(Meeting.Meeting).annotate({ description: "The meeting: the header's `meeting` reference." }),
    text: Schema.String.annotate({ description: 'The reply, as one or a few short spoken-style sentences.' }),
    replyTo: Schema.optional(EntityId.annotate({ description: "The line answered: the header's `line`." })),
  }),
  output: Schema.Struct({
    line: EntityId.annotate({ description: 'The id of the transcript line the reply became.' }),
  }),
});
