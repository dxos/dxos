//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { AiService, TranscriptionService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Ref, Type } from '@dxos/echo';
import { File, Transcript } from '@dxos/types';

export const Create = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.transcription.create'),
    name: 'Create Transcript',
    icon: 'ph--microphone--regular',
  },
  input: Schema.Struct({
    name: Schema.optional(Schema.String),
    db: Database.Database,
  }),
  output: Schema.Struct({
    object: Type.getSchema(Transcript.Transcript),
  }),
});

export const Open = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.transcription.open'),
    name: 'Open',
    description: 'Opens and reads the contents of a transcription object.',
    icon: 'ph--folder-open--regular',
  },
  input: Schema.Struct({
    transcript: Ref.Ref(Transcript.Transcript).annotate({
      description: 'The ID of the transcription object.',
    }),
  }),
  output: Schema.Struct({
    content: Schema.String,
  }),
  services: [Database.Service],
});

export const Summarize = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.transcription.summarize'),
    name: 'Summarize',
    description: 'Summarize a transcript of a meeting.',
    icon: 'ph--text-align-left--regular',
  },
  input: Schema.Struct({
    transcript: Schema.String.annotate({
      description: 'The transcript of the meeting.',
    }),
    notes: Schema.optional(Schema.String).annotate({
      description: 'Additional notes from the participants.',
    }),
  }),
  output: Schema.Struct({
    summary: Schema.String.annotate({
      description: 'The summary of the transcript.',
    }),
  }),
  services: [AiService.AiService],
}).pipe(Operation.visible);

export const TranscribeFile = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.transcription.transcribeFile'),
    name: 'Transcribe File',
    description: 'Transcribes an audio recording into a new transcript.',
    icon: 'ph--file-audio--regular',
  },
  input: Schema.Struct({
    file: Ref.Ref(File.File).annotate({
      description: 'The audio file to transcribe.',
    }),
    started: Schema.String.annotate({
      description: 'When the recording began, as an ISO-8601 date and time.',
    }),
  }),
  output: Schema.Struct({
    transcript: Ref.Ref(Transcript.Transcript).annotate({
      description: 'The new transcript.',
    }),
  }),
  services: [Database.Service, TranscriptionService.TranscriptionService],
}).pipe(Operation.visible);

export const AnnotateUtterance = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.transcription.annotateUtterance'),
    name: 'Annotate Utterance',
    description:
      'Find the names in an utterance and link the people and organizations they mean to objects in the space.',
    icon: 'ph--text-t--regular',
  },
  input: Schema.Struct({
    utterance: Schema.Struct({ id: Schema.String, text: Schema.String }),
  }),
  output: Schema.Struct({
    annotations: Schema.Array(Transcript.EntityAnnotation),
  }),
  services: [Database.Service],
});
