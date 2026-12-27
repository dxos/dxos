//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Obj, Type } from '@dxos/echo';
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';

import { Meeting, MeetingOperation, MeetingView } from '#types';

const CreateMeetingSchema = Schema.Struct({
  name: Schema.optional(Schema.String.annotate({ title: 'Name' })),
});

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(SpaceCapabilities.CreateObjectEntry, {
      id: Type.getTypename(Meeting.Meeting),
      inputSchema: CreateMeetingSchema,
      createObject: ({ name }: Schema.Schema.Type<typeof CreateMeetingSchema>, { db }) =>
        Effect.gen(function* () {
          // `Create` also makes the transcript, notes and summary, and stores the meeting in `db`.
          const { object } = yield* Operation.invoke(MeetingOperation.Create, { name, db });
          const id = Obj.getURI(object);
          // A meeting made by hand is made to be held, so it opens on its call rather than its empty notes.
          const [viewState] = yield* Capability.getAll(AttentionCapabilities.ViewState);
          viewState?.set(MeetingView.aspect, id, { tab: 'call' });
          return { id, object };
        }),
    });
  }),
);
