//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

import { transcriptFor } from './transcript.ts';

/** One `## heading` section of a research note. */
export type ProfileSection = {
  readonly heading: string;
  readonly body: string;
};

/** The sections {@link organizationProfilePrompt} asks for, in order. */
export const ORGANIZATION_PROFILE_HEADINGS = ['Overview', 'Relationship', 'Open items'] as const;

/**
 * The prompt that writes a research note about an organization from the mail exchanged with its people. The answer is
 * markdown with the {@link ORGANIZATION_PROFILE_HEADINGS} as `##` headings; {@link profileSections} reads it back.
 */
export const organizationProfilePrompt = ({
  organization,
  messages,
}: {
  readonly organization: string;
  /** The mail with the organization's people; sorted oldest first here. */
  readonly messages: readonly Message.Message[];
}): string => {
  const sorted = [...messages].sort((left, right) => Date.parse(left.created) - Date.parse(right.created));
  return [
    `Write a research note about ${organization} for the owner of this mailbox, from the email below that the owner`,
    `exchanged with people at ${organization}. Use exactly these three sections, each opening with its heading line:`,
    '',
    '## Overview',
    `Two or three sentences: who ${organization} is, what they do, and why they write to the owner.`,
    '## Relationship',
    'Where things stand between the owner and them now: what was asked, proposed, agreed or paid. When messages',
    'disagree, prefer the most recent.',
    '## Open items',
    'One "- " bullet per thing someone is waiting on, saying who owes it and any deadline. Write "None." when nothing',
    'is open.',
    '',
    'State only what the email says; do not invent facts. No preamble, no title, nothing outside the three sections.',
    '',
    `MESSAGES: ${sorted.length}`,
    '',
    transcriptFor(sorted, { withSubject: true }),
  ].join('\n');
};

/**
 * The `## heading` sections of a model's markdown answer, in order. Text before the first heading and sections with an
 * empty body are dropped.
 */
export const profileSections = (text: string): ProfileSection[] => {
  const sections: { heading: string; lines: string[] }[] = [];
  for (const line of text.split('\n')) {
    const heading = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      sections.push({ heading: heading[1], lines: [] });
    } else {
      sections.at(-1)?.lines.push(line);
    }
  }
  return sections
    .map(({ heading, lines }) => ({ heading, body: lines.join('\n').trim() }))
    .filter((section) => section.body.length > 0);
};
