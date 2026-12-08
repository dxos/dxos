//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { organizationProfilePrompt, profileSections } from './profile.ts';

const makeMessage = ({ minutes, subject, body }: { minutes: number; subject: string; body: string }) =>
  Message.make({
    created: new Date(Date.parse('2026-07-01T00:00:00.000Z') + minutes * 60_000).toISOString(),
    sender: { name: 'Ada', email: 'ada@lumenlabs.example' },
    blocks: [{ _tag: 'text', text: body }],
    properties: { subject },
  });

describe('organization profile', () => {
  test('the prompt lists the mail oldest first, each with its subject', ({ expect }) => {
    const later = makeMessage({ minutes: 10, subject: 'Proposal', body: 'Here is the proposal.' });
    const earlier = makeMessage({ minutes: 0, subject: 'Intro', body: 'Nice to meet you.' });
    const prompt = organizationProfilePrompt({ organization: 'Lumenlabs', messages: [later, earlier] });

    expect(prompt).toContain('## Open items');
    expect(prompt).toContain('SUBJECT: Intro');
    expect(prompt.indexOf('Nice to meet you.')).toBeLessThan(prompt.indexOf('Here is the proposal.'));
  });

  test('sections are read back from the answer', ({ expect }) => {
    const answer = [
      'Here is the note:',
      '## Overview',
      'Lumenlabs builds lighting.',
      '',
      '## Relationship ##',
      'A proposal is out.',
      '## Open items',
      '',
      '- Ada owes a quote by Friday.',
      '## Empty',
    ].join('\n');

    expect(profileSections(answer)).toEqual([
      { heading: 'Overview', body: 'Lumenlabs builds lighting.' },
      { heading: 'Relationship', body: 'A proposal is out.' },
      { heading: 'Open items', body: '- Ada owes a quote by Friday.' },
    ]);
  });
});
