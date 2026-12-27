//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Transcription, useFeedModelAdapter } from '@dxos/react-ui-transcription';
import { type Transcript } from '@dxos/types';

import { type Company, useShowcase } from './ShowcaseProvider.tsx';

const SECOND = 1_000;

const HOST = 'Robin Vale';

/** What was said in the meeting with a company, each turn as long as its words take to say. */
const createLines = ({ id, name, description, statusTitle, people }: Company): Transcript.Line[] => {
  const first = people[0]?.name ?? name;
  const last = people.at(-1)?.name ?? name;
  const turns: [speaker: string, text: string][] = [
    [HOST, `Thanks for making the time. I have ${name} down as ${statusTitle.toLowerCase()}, is that still right?`],
    [first, 'It is. Let me say what we do, for anyone who has not met us.'],
    [first, description],
    [HOST, 'And what would you need from us to take the next step?'],
    [last, 'A plan we can show the board. Two pages, with the dates and the cost.'],
    [HOST, 'You will have a draft by Friday. Who should read it first?'],
    [last, `Send it to ${first === last ? 'me' : `${first} and me`}, and we will answer within a day.`],
    [HOST, `Good. I will write this up and share it with everyone at ${name}.`],
  ];
  let clock = 0;
  return turns.map(([speaker, text], index) => {
    const start = clock;
    const end = start + text.split(' ').length * 0.4 * SECOND;
    clock = end + SECOND;
    return {
      _tag: 'utterance',
      id: `${id}-${index}`,
      final: true,
      text,
      start,
      end,
      speaker: { id: speaker, actor: { name: speaker } },
      entities: [],
    };
  });
};

// Module-level: the model adapter rebuilds its model whenever the renderer's identity changes.
const renderLine = (line: Transcript.Line | Transcript.Gap): string[] =>
  line._tag === 'gap' ? [] : [`###### ${line.speaker?.actor?.name ?? 'Speaker'}`, line.text, ''];

const MeetingTranscript = ({ company }: { company: Company }) => {
  const lines = useMemo(() => createLines(company), [company]);
  const model = useFeedModelAdapter<Transcript.Line | Transcript.Gap>(renderLine, lines);
  return <Transcription model={model} />;
};

/** `Transcription` from `react-ui-transcription`: the meeting with the selected company, or with the first one. */
export const TranscriptView = () => {
  const { companies, selected } = useShowcase();
  const company = companies.find(({ id }) => id === selected) ?? companies[0];
  return <MeetingTranscript key={company.id} company={company} />;
};
