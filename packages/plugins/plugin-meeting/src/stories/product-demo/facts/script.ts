//
// Copyright 2026 DXOS.org
//

import { type Script } from '../script.ts';

type Kind = 'person' | 'org' | 'event' | 'concept' | 'thing';

/** A proposition as the extraction model answers it: fields of pipeline-rdf's `ExtractedFact`. */
export type ScriptedFact = {
  readonly subject: string;
  readonly predicate: string;
  readonly object: string;
  readonly subjectType: Kind;
  readonly objectType: Kind;
  /** `-` for a negated proposition; positive when absent. */
  readonly polarity?: '-';
};

type FactsLine = {
  readonly speaker: 'astrid' | 'lucia';
  readonly text: string;
  /** What the scripted extraction model reads in the line; a real model reads the line itself. */
  readonly facts: readonly ScriptedFact[];
};

/**
 * The revenue call cut down to four lines that state things about people and companies the space knows. Nobody names
 * Kai, so no line is handed to the agent: the only model requests are the routine's fact extractions.
 */
export const LINES: readonly FactsLine[] = [
  {
    speaker: 'astrid',
    text: 'Thanks for joining, Lucía. Before the board update I want to go through third quarter revenue.',
    facts: [
      {
        subject: 'Astrid Holm',
        predicate: 'reviews',
        object: 'third quarter revenue',
        subjectType: 'person',
        objectType: 'concept',
      },
    ],
  },
  {
    speaker: 'lucia',
    text: 'Northpine Robotics is still our largest account, and Grace Liu confirmed the renewal last week.',
    facts: [
      {
        subject: 'Northpine Robotics',
        predicate: 'is largest account of',
        object: 'Alien Labs',
        subjectType: 'org',
        objectType: 'org',
      },
      {
        subject: 'Grace Liu',
        predicate: 'confirmed renewal of',
        object: 'Northpine Robotics',
        subjectType: 'person',
        objectType: 'org',
      },
    ],
  },
  {
    speaker: 'astrid',
    text: 'Good. Nadia Petrov was not happy after the cache incident at Okapi Payments.',
    facts: [
      {
        subject: 'Nadia Petrov',
        predicate: 'is happy about',
        object: 'cache incident',
        subjectType: 'person',
        objectType: 'event',
        polarity: '-',
      },
      {
        subject: 'Okapi Payments',
        predicate: 'was affected by',
        object: 'cache incident',
        subjectType: 'org',
        objectType: 'event',
      },
    ],
  },
  {
    speaker: 'lucia',
    text: 'Okapi Payments paid the September invoice, but they dropped twelve seats. Lumen Biotech signed in September.',
    facts: [
      {
        subject: 'Okapi Payments',
        predicate: 'paid',
        object: 'September invoice',
        subjectType: 'org',
        objectType: 'thing',
      },
      {
        subject: 'Okapi Payments',
        predicate: 'dropped',
        object: 'twelve seats',
        subjectType: 'org',
        objectType: 'thing',
      },
      {
        subject: 'Lumen Biotech',
        predicate: 'signed in',
        object: 'September',
        subjectType: 'org',
        objectType: 'concept',
      },
    ],
  },
];

export const SCRIPT: Script = {
  cues: LINES.map(({ speaker, text }) => ({ kind: 'say', speaker, text })),
  replies: {},
};
